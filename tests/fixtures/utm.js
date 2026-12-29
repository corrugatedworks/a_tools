// a_tools © 2026 Utku Coşkuner. Free for non-commercial use only, commercial use is not allowed: PolyForm Noncommercial 1.0.0, see LICENSE.
// The site's ATUtm (assets/lib/utm.js) in Node, so fixtures turn local metres into degrees with the same scale as the tools.
const fs = require('fs'), vm = require('vm'), path = require('path');
const ctx = { window: {}, Math };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'lib', 'utm.js'), 'utf8'), ctx);
module.exports = ctx.window.ATUtm;
