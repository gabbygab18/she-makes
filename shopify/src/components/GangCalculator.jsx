import { useState } from 'react';

import { accent } from '@/lib/accent';
import { money } from '@/lib/money';
import { sheetSizes, estimate, artworkNotes } from '@/lib/gangsheet';

/**
 * DTF cost estimator: designs in, sheets and price out.
 *
 * Each mode (DTF, UV DTF) is one of the shop's gang sheet products, so the
 * lengths and prices are whatever the shop sells today. The maths is in
 * lib/gangsheet.js.
 */
let nextId = 1;
const blankRow = () => ({ id: nextId++, w: '', h: '', qty: 1, art: null });
const round2 = (number) => Math.round(number * 100) / 100;

/**
 * Reads an artwork file in the browser: pixel size, and whether any pixel is
 * see-through. Nothing is uploaded. The alpha scan runs on a copy at most
 * 256px across, which is plenty to find a transparent background.
 */
async function readArtwork(file) {
    const url = URL.createObjectURL(file);

    try {
        const image = new Image();
        image.src = url;
        await image.decode();

        const pxW = image.naturalWidth;
        const pxH = image.naturalHeight;
        let transparent = false;

        if (file.type !== 'image/jpeg') {
            const scale = Math.min(1, 256 / Math.max(pxW, pxH));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(pxW * scale));
            canvas.height = Math.max(1, Math.round(pxH * scale));

            const context = canvas.getContext('2d');
            context.drawImage(image, 0, 0, canvas.width, canvas.height);

            const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
            for (let i = 3; i < data.length; i += 4) {
                if (data[i] < 250) {
                    transparent = true;
                    break;
                }
            }
        }

        return { url, name: file.name, type: file.type, pxW, pxH, transparent };
    } catch (error) {
        URL.revokeObjectURL(url);
        return { error: 'Couldn’t read this file. Use a PNG or JPG.' };
    }
}

function Artwork({ row, onPick, onClear }) {
    const art = row.art;

    if (!art) {
        return (
            <label className="sm-calc__upload">
                <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(event) => event.target.files[0] && onPick(event.target.files[0])}
                />
                <span>+ Check artwork quality</span>
                <small>Optional. Your file stays on your device.</small>
            </label>
        );
    }

    if (art.error) {
        return (
            <div className="sm-calc__art">
                <p className="sm-calc__error" role="alert">{art.error}</p>
                <button type="button" className="sm-calc__reset" onClick={onClear}>Try another file</button>
            </div>
        );
    }

    return (
        <div className="sm-calc__art">
            <img src={art.url} alt="" className="sm-calc__thumb" />
            <div className="sm-calc__art-body">
                <p className="sm-calc__art-name">
                    {art.name} <span className="sm-mono">{art.pxW} × {art.pxH}px</span>
                </p>
                <ul className="sm-calc__notes">
                    {artworkNotes(art, row.w, row.h).map((note) => (
                        <li key={note.text} className={`is-${note.level}`}>{note.text}</li>
                    ))}
                </ul>
                <button type="button" className="sm-calc__reset" onClick={onClear}>Remove file</button>
            </div>
        </div>
    );
}

function Preview({ sheet, width, gap, index, count, designs }) {
    const length = sheet.size.length;

    return (
        <figure className="sm-calc__sheet">
            <svg
                viewBox={`0 0 ${width} ${length}`}
                role="img"
                aria-label={`Sheet ${index + 1}: ${width} by ${length} inches`}
            >
                <rect width={width} height={length} className="sm-calc__sheet-bg" />
                {sheet.rows.map((row, r) => {
                    const design = designs[row.index];
                    const art = design?.art?.url ? design.art : null;
                    // The layout may have turned the design sideways.
                    const turned = Math.abs(row.w - Number(design?.w)) > 1e-9;

                    return Array.from({ length: row.count }, (_, i) => {
                        const x = i * (row.w + gap);

                        if (!art) {
                            return (
                                <rect
                                    key={`${r}-${i}`}
                                    x={x}
                                    y={row.y}
                                    width={row.w}
                                    height={row.h}
                                    className={`sm-calc__piece sm-calc__piece--${row.index % 4}`}
                                />
                            );
                        }

                        const cx = x + row.w / 2;
                        const cy = row.y + row.h / 2;
                        const w = turned ? row.h : row.w;
                        const h = turned ? row.w : row.h;

                        return (
                            <image
                                key={`${r}-${i}`}
                                href={art.url}
                                x={cx - w / 2}
                                y={cy - h / 2}
                                width={w}
                                height={h}
                                preserveAspectRatio="none"
                                transform={turned ? `rotate(90 ${cx} ${cy})` : undefined}
                            />
                        );
                    });
                })}
            </svg>
            <figcaption className="sm-mono">
                {count > 1 ? `Sheet ${index + 1} · ` : ''}
                {width}″ × {length}″
            </figcaption>
        </figure>
    );
}

export default function GangCalculator({
    eyebrow = '',
    heading = '',
    body = '',
    note = '',
    currency = 'CAD',
    gap = 0.25,
    modes = [],
}) {
    const usable = modes
        .map((mode) => ({ ...mode, sizes: sheetSizes(mode.variants || [], mode.width) }))
        .filter((mode) => mode.width > 0 && mode.sizes.length);

    const [modeIndex, setModeIndex] = useState(0);
    const [rows, setRows] = useState(() => [blankRow()]);

    const mode = usable[Math.min(modeIndex, usable.length - 1)];

    // A product is picked but no variant names a length ("Small", "Default
    // Title"): say so, rather than render nothing.
    if (!mode) {
        return (
            <div className="sm-section sm-calc">
                <div className="sm-container">
                    <p className="sm-calc__error">
                        The cost estimator can’t read the sheet sizes. Each variant of the gang sheet product needs a
                        length in its name, like “22.5 x 60”.
                    </p>
                </div>
            </div>
        );
    }

    const result = estimate(rows, { width: mode.width, gap, sizes: mode.sizes });

    const patch = (id, change) =>
        setRows((current) => current.map((row) => (row.id === id ? { ...row, ...change(row) } : row)));

    // With artwork attached, width and height keep the file's proportions.
    const update = (id, key, value) =>
        patch(id, (row) => {
            const art = row.art?.pxW ? row.art : null;
            const number = Number(value);

            if (!art || !(number > 0) || key === 'qty') return { [key]: value };
            if (key === 'w') return { w: value, h: round2((number * art.pxH) / art.pxW) };
            return { h: value, w: round2((number * art.pxW) / art.pxH) };
        });

    const release = (row) => row.art?.url && URL.revokeObjectURL(row.art.url);

    const pickArtwork = async (id, file) => {
        const art = await readArtwork(file);

        patch(id, (row) => {
            release(row);
            if (art.error) return { art };

            // No size typed yet: start at the file's 300 DPI size, capped to
            // the sheet, so the first check reads sharp.
            const w = Number(row.w) > 0 ? Number(row.w) : Math.min(mode.width, Math.floor((art.pxW / 300) * 4) / 4 || 0.25);
            return { art, w, h: round2((w * art.pxH) / art.pxW) };
        });
    };

    const clearArtwork = (id) =>
        patch(id, (row) => {
            release(row);
            return { art: null };
        });

    const errorFor = (index) => result.errors.find((error) => error.index === index);
    const longest = mode.sizes[mode.sizes.length - 1].length;

    return (
        <div className="sm-section sm-calc">
            <div className="sm-container">
                <div className="sm-calc__head">
                    {eyebrow && <p className="sm-eyebrow">{eyebrow}</p>}
                    {heading && <h1 className="sm-heading sm-heading--md">{accent(heading)}</h1>}
                    {body && <p className="sm-body sm-calc__intro">{body}</p>}
                </div>

                <div className="sm-calc__grid">
                    <div className="sm-calc__card">
                        {usable.length > 1 && (
                            <div className="sm-calc__modes" role="group" aria-label="Transfer type">
                                {usable.map((each, index) => (
                                    <button
                                        type="button"
                                        key={each.label}
                                        className={`sm-pill${index === modeIndex ? ' is-active' : ''}`}
                                        aria-pressed={index === modeIndex}
                                        onClick={() => setModeIndex(index)}
                                    >
                                        {each.label} ({each.width}″ wide)
                                    </button>
                                ))}
                            </div>
                        )}

                        <div className="sm-calc__rows">
                            {rows.map((row, index) => {
                                const error = errorFor(index);

                                return (
                                    <div className="sm-calc__row" key={row.id}>
                                        <p className="sm-calc__row-label sm-mono">Design {index + 1}</p>
                                        <div className="sm-calc__inputs">
                                            {[
                                                ['w', 'Width (in)', '0.25'],
                                                ['h', 'Height (in)', '0.25'],
                                                ['qty', 'Qty', '1'],
                                            ].map(([key, label, step]) => (
                                                <div className="sm-field" key={key}>
                                                    <label htmlFor={`sm-calc-${row.id}-${key}`}>{label}</label>
                                                    <input
                                                        id={`sm-calc-${row.id}-${key}`}
                                                        type="number"
                                                        inputMode={key === 'qty' ? 'numeric' : 'decimal'}
                                                        min={step}
                                                        step={step}
                                                        value={row[key]}
                                                        aria-invalid={Boolean(error) || undefined}
                                                        onChange={(event) => update(row.id, key, event.target.value)}
                                                    />
                                                </div>
                                            ))}
                                            {rows.length > 1 && (
                                                <button
                                                    type="button"
                                                    className="sm-calc__remove"
                                                    aria-label={`Remove design ${index + 1}`}
                                                    onClick={() => {
                                                        release(row);
                                                        setRows((current) => current.filter((r) => r.id !== row.id));
                                                    }}
                                                >
                                                    ×
                                                </button>
                                            )}
                                        </div>
                                        {error && <p className="sm-calc__error" role="alert">{error.message}</p>}
                                        <Artwork
                                            row={row}
                                            onPick={(file) => pickArtwork(row.id, file)}
                                            onClear={() => clearArtwork(row.id)}
                                        />
                                    </div>
                                );
                            })}
                        </div>

                        <div className="sm-calc__actions">
                            <button
                                type="button"
                                className="sm-button sm-button--secondary"
                                onClick={() => setRows((current) => [...current, blankRow()])}
                            >
                                + Add design
                            </button>
                            <button
                                type="button"
                                className="sm-calc__reset"
                                onClick={() => {
                                    rows.forEach(release);
                                    setRows([blankRow()]);
                                }}
                            >
                                Reset
                            </button>
                        </div>

                        <p className="sm-calc__fine">
                            {mode.width}″ wide, up to {longest}″ long per sheet, {gap}″ between designs.
                        </p>
                    </div>

                    <div className="sm-calc__card sm-calc__result" aria-live="polite">
                        <dl className="sm-calc__stats">
                            <div>
                                <dt>Total length</dt>
                                <dd>{result.length}″</dd>
                            </div>
                            <div>
                                <dt>Gang sheets</dt>
                                <dd>{result.sheets.length}</dd>
                            </div>
                            <div>
                                <dt>Total</dt>
                                <dd className="sm-calc__price">{money(result.total, currency)}</dd>
                            </div>
                            <div>
                                <dt>Cost each</dt>
                                <dd>{result.pieces ? money(Math.round(result.total / result.pieces), currency) : '—'}</dd>
                            </div>
                        </dl>

                        {result.sheets.length > 0 ? (
                            <>
                                <ul className="sm-calc__lines">
                                    {Object.values(
                                        result.sheets.reduce((lines, sheet) => {
                                            const line = (lines[sheet.size.title] ||= { size: sheet.size, count: 0 });
                                            line.count += 1;
                                            return lines;
                                        }, {}),
                                    ).map(({ size, count }) => (
                                        <li key={size.title}>
                                            <span>{count > 1 ? `${count} × ` : ''}{size.title}</span>
                                            <span>{money(size.price * count, currency)}</span>
                                        </li>
                                    ))}
                                </ul>
                                <div className="sm-calc__preview">
                                    {result.sheets.map((sheet, index) => (
                                        <Preview
                                            key={index}
                                            sheet={sheet}
                                            width={mode.width}
                                            gap={gap}
                                            designs={rows}
                                            index={index}
                                            count={result.sheets.length}
                                        />
                                    ))}
                                </div>
                            </>
                        ) : (
                            <p className="sm-calc__empty">Enter a design size and quantity to see your sheets.</p>
                        )}

                        {mode.url && (
                            <a className="sm-button sm-button--primary" href={mode.url}>
                                Build your gang sheet
                            </a>
                        )}

                        <p className="sm-calc__fine">
                            Estimate only. Preview shows an approximate layout; real packing depends on your design shapes.
                            {note ? ` ${note}` : ''}
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
}
