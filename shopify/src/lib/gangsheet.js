/**
 * Gang sheet maths for the cost estimator. No React here, so it can be checked
 * on its own: node gangsheet_check.mjs
 *
 * Sheet lengths and prices are not typed into the theme. They come from the
 * shop's own gang sheet product, one variant per length, so the estimate
 * moves when the price does.
 */

/**
 * A variant title as a sheet length in inches, or null.
 *   "22.5 x 60"  -> 60     "22.5in x 5ft" -> 60     "24 inches" -> 24
 * The sheet width is dropped wherever it appears; the longest number left is
 * the length.
 */
export function sheetLength(title, width) {
    const numbers = [...String(title).matchAll(/(\d+(?:\.\d+)?)\s*(ft|feet|foot|'|′)?/gi)]
        .map(([, number, feet]) => Number(number) * (feet ? 12 : 1))
        .filter((inches) => inches > 0 && Math.abs(inches - width) > 0.01);

    return numbers.length ? Math.max(...numbers) : null;
}

/** Variants that read as a length, shortest first. */
export function sheetSizes(variants, width) {
    return variants
        .filter((variant) => variant.available !== false)
        .map((variant) => ({ ...variant, length: sheetLength(variant.title, width) }))
        .filter((variant) => variant.length)
        .sort((a, b) => a.length - b.length);
}

/**
 * Lays designs out in plain rows, the way a gang sheet is usually built: each
 * design fills the width as many times as it fits, turned whichever way
 * makes its rows shorter.
 *
 * ponytail: row packing, not true nesting. Mixed shapes can share a row on a
 * real sheet, so this errs a little long — the right side of an estimate.
 */
export function estimate(designs, { width, gap, sizes }) {
    const maxLength = sizes.length ? sizes[sizes.length - 1].length : 0;
    const rows = [];
    const errors = [];
    let pieces = 0;

    designs.forEach((design, index) => {
        const w = Number(design.w);
        const h = Number(design.h);
        const qty = Math.floor(Number(design.qty));

        if (!(w > 0 && h > 0 && qty > 0)) return;

        let best = null;

        for (const [across, down] of [[w, h], [h, w]]) {
            const perRow = Math.floor((width + gap) / (across + gap));

            if (perRow < 1 || down > maxLength) continue;

            const length = Math.ceil(qty / perRow) * (down + gap);

            if (!best || length < best.length) best = { across, down, perRow, length };
        }

        if (!best) {
            errors.push({ index, message: `Too big for a ${width}″ wide sheet` });
            return;
        }

        pieces += qty;

        for (let left = qty; left > 0; left -= best.perRow) {
            rows.push({ index, w: best.across, h: best.down, count: Math.min(left, best.perRow) });
        }
    });

    // Fill each sheet to the longest length sold, then start another.
    const sheets = [];
    let sheet = null;

    for (const row of rows) {
        const needed = sheet ? sheet.used + gap + row.h : row.h;

        if (!sheet || needed > maxLength) {
            sheet = { used: row.h, rows: [{ ...row, y: 0 }] };
            sheets.push(sheet);
        } else {
            sheet.rows.push({ ...row, y: sheet.used + gap });
            sheet.used = needed;
        }
    }

    // Each sheet bought at the cheapest length that holds it.
    let total = 0;

    for (const each of sheets) {
        each.size = sizes
            .filter((size) => size.length >= each.used - 1e-9)
            .reduce((cheapest, size) => (!cheapest || size.price < cheapest.price ? size : cheapest), null);
        total += each.size.price;
    }

    return {
        sheets,
        errors,
        pieces,
        total,
        length: sheets.reduce((sum, each) => sum + each.size.length, 0),
    };
}

/**
 * What an artwork file will look like printed at w x h inches, against the
 * shop's own file rules: 300 DPI at print size, PNG with a transparent
 * background. Each note is { level: 'good' | 'warn' | 'bad', text }.
 */
export function artworkNotes({ pxW, pxH, type, transparent }, w, h) {
    const notes = [];
    const inW = Number(w);
    const inH = Number(h);

    if (inW > 0 && inH > 0) {
        const dpi = Math.floor(Math.min(pxW / inW, pxH / inH));
        const maxWidth = Math.floor((pxW / 300) * 10) / 10;

        if (dpi >= 300) {
            notes.push({ level: 'good', text: `${dpi} DPI at this size: sharp.` });
        } else if (dpi >= 150) {
            notes.push({ level: 'warn', text: `${dpi} DPI at this size: may print a little soft. 300 is ideal, about ${maxWidth}″ wide for this file.` });
        } else {
            notes.push({ level: 'bad', text: `${dpi} DPI at this size: will print blurry. Use a bigger file, or print it ${maxWidth}″ wide or smaller.` });
        }
    }

    if (type === 'image/jpeg') {
        notes.push({ level: 'bad', text: 'JPG has no transparency, so it prints with a box around it. Save it as a PNG.' });
    } else if (!transparent) {
        notes.push({ level: 'warn', text: 'No transparent background found. If the background isn’t meant to print, remove it and save as a PNG.' });
    } else {
        notes.push({ level: 'good', text: 'Transparent background.' });
    }

    return notes;
}
