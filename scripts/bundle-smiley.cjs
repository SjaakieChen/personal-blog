const fs = require('node:fs');
const path = require('node:path');
const demo = 'assets/evidence/demos/joy-checkpoint-5850-live';

// Ship one HTML response for the sandboxed portfolio frames and direct CV links.
// Keep demo.js and demo.css intact for cached HTML and the local writing desk.
function bundle(root) {
  const read = name => fs.readFileSync(path.join(root, demo, name), 'utf8');
  let html = read('index.html');
  let js = read('demo.js');
  const css = read('demo.css');
  const model = /const data = (\{.*\});/;
  const snapshot = /const grown = (\{.*\});/;
  const data = JSON.parse(js.match(model)[1]);
  const grown = JSON.parse(js.match(snapshot)[1]);
  const saved = grown.data;
  delete grown.data;
  if (!/^[A-Za-z0-9+/]+=*$/.test(saved)) throw Error('Invalid snapshot');
  for (const [key, values] of Object.entries(data.weights)) {
    const bytes = Buffer.alloc(values.length * 4);
    values.forEach((v, i) => bytes.writeFloatLE(v, 4 * i));
    data.weights[key] = bytes.toString('base64');
  }
  js = js.replace(model, () => 'const data = ' + JSON.stringify(data) + ';')
    .replace(snapshot, () => 'const grown = ' + JSON.stringify(grown) + ';\n' +
      '    Object.defineProperty(grown, "data", {get: () => document.getElementById("saved-state").textContent});');
  if (/<\/script/i.test(js) || /<\/style/i.test(css)) throw Error('Unsafe inline asset');
  // The parser executes the model before downloading the optional 256-step example.
  html = html.replace(/<link rel="stylesheet" href="\.\/demo\.css[^"]*">/, () => '<style>' + css + '</style>')
    .replace(/<script src="\.\/demo\.js[^"]*" defer><\/script>/, '')
    .replace('</body>', () => '<script>\n' + js + '\n</script>\n' +
      '<script type="application/octet-stream" id="saved-state">' + saved + '</script>\n</body>');
  if (!html.includes('<style>') || !html.includes('id="saved-state"') || /<script src=/.test(html)) {
    throw Error('Unexpected smiley page structure');
  }
  return html;
}

if (require.main === module) {
  const output = path.join(process.argv[2], demo);
  const html = bundle(path.join(__dirname, '..'));
  fs.mkdirSync(output, {recursive: true});
  fs.writeFileSync(path.join(output, 'index.html'), html);
}
module.exports = {bundle};
