/* eslint-env jest */
const assert = require('node:assert/strict');
const {clipFile} = require('../views/camera-event-clip/clipFile.ts');

test('shares a file URL but supplies an absolute path to VLC', () => {
  const path = '/private/Cache/câmera #1 (50%).mp4';
  const uri = 'file:///private/Cache/c%C3%A2mera%20%231%20(50%25).mp4';
  assert.deepEqual(clipFile(path, 200, 'video/mp4'), {path, uri});
  assert.deepEqual(clipFile(uri, 200), {path, uri});
});

test('rejects HTTP errors and login pages saved as mp4', () => {
  const path = '/cache/clip.mp4';
  for (const status of [0, 302, 401, 404, 500, NaN]) {
    assert.throws(() => clipFile(path, status));
  }
  for (const type of ['text/html', 'Application/JSON; charset=utf-8']) {
    assert.throws(() => clipFile(path, 200, type));
  }
});

test('rejects missing or non-local cache paths', () => {
  for (const path of ['', 'file://', 'relative.mp4', 'https://host/video']) {
    assert.throws(() => clipFile(path, 200));
  }
});
