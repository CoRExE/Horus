import assert from 'node:assert/strict';
import { ACCENT_PRESETS, DEFAULT_ACCENT, accentAlpha, isReadableAccent, resolveAccent } from '../src/accent';

export function testAccent() {
  for (const preset of ACCENT_PRESETS) assert.ok(isReadableAccent(preset.value), preset.name);
  assert.equal(isReadableAccent('#202020'), false);
  assert.equal(isReadableAccent('19f3ff'), false);
  assert.equal(resolveAccent('#3DFF9A'), '#3dff9a');
  assert.equal(resolveAccent('#101010'), DEFAULT_ACCENT);
  assert.equal(resolveAccent(undefined), DEFAULT_ACCENT);
  assert.equal(accentAlpha('#19f3ff', 0.26), 'rgba(25, 243, 255, 0.26)');
}
