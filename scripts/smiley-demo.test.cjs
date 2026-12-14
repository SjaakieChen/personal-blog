const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../assets/evidence/demos/joy-checkpoint-5850-live/demo.js'), 'utf8');

const {bundle} = require('./bundle-smiley.cjs');
const html = bundle(path.join(__dirname, '..'));
const packed = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const saved = html.match(/id="saved-state">([^<]+)/)[1];
const original = JSON.parse(source.match(/const data = (\{.*\});/)[1]);
test('portfolio build boots with one request and streams the saved example last', () => {
  assert.doesNotMatch(html, /<script src=|<link rel="stylesheet"/);
  assert.ok(html.indexOf('blog-demo-ready') < html.indexOf('id="saved-state"'));
  assert.ok(require('node:zlib').gzipSync(html.split('</script>')[0]).length < 65536);
});

for (const [label, script, hasProgress] of [
  ['cached older', source, false], ['current', source, true], ['single-file', packed, true]
]) {
  test(`smiley initializes and reports failures with ${label} markup`, () => {
    const messages = [], frames = new Map();
    let nextFrame = 0;
    const context = {
      createImageData: (width, height) => ({data: new Uint8ClampedArray(width * height * 4)}),
      putImageData() {}
    };
    const canvas = () => ({getContext: () => context, addEventListener() {}});
    const elements = {
      '[data-simulation]': canvas(), '[data-target]': canvas(),
      '[data-reset]': {addEventListener() {}},
      '[data-announcement]': {textContent: ''}, '[data-failure]': {hidden: true, textContent: ''},
      '[data-progress]': hasProgress ? {dataset: {}} : null
    };
    const root = {querySelector: selector => elements[selector]};
    const sandbox = {
      document: {getElementById: id => id === 'saved-state' ? null : root, hidden: false, addEventListener() {}},
      parent: {postMessage: message => messages.push(message)},
      addEventListener() {},
      requestAnimationFrame: callback => {frames.set(++nextFrame, callback); return nextFrame;},
      cancelAnimationFrame: id => frames.delete(id),
      atob: value => Buffer.from(value, 'base64').toString('binary'),
      performance: {now: () => 0}, setTimeout, clearTimeout
    };
    sandbox.window = sandbox;
    vm.runInNewContext(script, sandbox);
    assert.ok(root.demo, 'the model initializes even without the optional progress element');
    assert.ok(messages.some(message => message.type === 'blog-demo-ready'));
    assert.equal(root.demo.running, true);

    for (const [key, values] of Object.entries(original.weights)) {
      assert.deepEqual(Float32Array.from(root.demo.model.weights[key]), Float32Array.from(values));
    }
    const model = root.demo;
    assert.equal(model.model.iteration, 8000);
    model.engine.step();
    assert.equal(model.engine.steps, 1);
    sandbox.document.getElementById = id => id === 'saved-state' ? {textContent: saved} : root;
    model.restore();
    assert.equal(model.engine.steps, 256);
    const before = model.engine.state.slice();
    model.damage(48, 48);
    assert.ok(before.some((x,i) => x !== model.engine.state[i]));
    model.seed();
    assert.equal(model.engine.steps, 0);
    root.demo.engine.step = () => {throw new Error('Test inference failure');};
    const callback = frames.values().next().value;
    assert.doesNotThrow(() => callback(100));
    assert.equal(root.demo.running, false);
    assert.ok(messages.some(message => message.type === 'blog-demo-error' && message.message === 'Test inference failure'),
      'error reporting still works if optional display markup is absent');
  });
}
