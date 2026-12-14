/**
 * The gang sheet estimate is a money path, so it gets a check of its own.
 *
 *     node gangsheet_check.mjs
 */
import assert from 'node:assert/strict';

import { sheetLength, sheetSizes, estimate, artworkNotes } from './src/lib/gangsheet.js';

assert.equal(sheetLength('22.5 x 60', 22.5), 60);
assert.equal(sheetLength('22.5" x 24"', 22.5), 24);
assert.equal(sheetLength('22.5in x 5ft', 22.5), 60);
assert.equal(sheetLength('24 inches', 22.5), 24);
assert.equal(sheetLength('Default Title', 22.5), null);

const sizes = sheetSizes(
    [
        { title: '22.5 x 60', price: 3000 },
        { title: '22.5 x 12', price: 800 },
        { title: '22.5 x 24', price: 1400 },
        { title: 'Default Title', price: 1 },
        { title: '22.5 x 36', price: 9999, available: false },
    ],
    22.5,
);
assert.deepEqual(sizes.map((size) => size.length), [12, 24, 60]);

const opts = { width: 22.5, gap: 0.25, sizes };

// 10 x 10 at 0.25 gap: 2 across, so 4 pieces is 2 rows = 20.25" on a 24" sheet.
let result = estimate([{ w: 10, h: 10, qty: 4 }], opts);
assert.equal(result.sheets.length, 1);
assert.equal(result.sheets[0].used, 20.25);
assert.equal(result.sheets[0].size.length, 24);
assert.equal(result.total, 1400);
assert.equal(result.pieces, 4);

// A 4 x 20 strip turns sideways rather than taking a 20" row each.
result = estimate([{ w: 4, h: 20, qty: 1 }], opts);
assert.equal(result.sheets[0].used, 4);
assert.equal(result.total, 800);

// More than the longest sheet holds spills over: 12 rows, 5 to a 60" sheet,
// so 60 + 60 + a 24" for the last 2 rows.
result = estimate([{ w: 10, h: 10, qty: 24 }], opts);
assert.equal(result.sheets.length, 3);
assert.equal(result.total, 3000 + 3000 + 1400);
assert.equal(result.length, 144);

// Wider than the sheet both ways is an error, not a price.
result = estimate([{ w: 30, h: 30, qty: 1 }], opts);
assert.equal(result.errors.length, 1);
assert.equal(result.total, 0);

// Empty rows are ignored.
assert.equal(estimate([{ w: '', h: 3, qty: 1 }], opts).sheets.length, 0);

// Artwork: 3000px wide at 10" is 300 DPI; at 20" it is 150.
const png = { pxW: 3000, pxH: 3000, type: 'image/png', transparent: true };
assert.deepEqual(artworkNotes(png, 10, 10).map((n) => n.level), ['good', 'good']);
assert.equal(artworkNotes(png, 20, 20)[0].level, 'warn');
assert.equal(artworkNotes(png, 25, 25)[0].level, 'bad');
assert.match(artworkNotes(png, 25, 25)[0].text, /10″ wide or smaller/);
assert.equal(artworkNotes({ ...png, type: 'image/jpeg', transparent: false }, 10, 10)[1].level, 'bad');
assert.equal(artworkNotes({ ...png, transparent: false }, 10, 10)[1].level, 'warn');
// No size yet: only the background note.
assert.equal(artworkNotes(png, '', '').length, 1);

console.log('gang sheet estimate ok');
