import assert from 'node:assert/strict';
import {
  chooseAudioTrack,
  isPreferredStreamLanguage,
  pickStreamLanguage,
  wantedAudioLanguage,
} from '../src/types';

export function testLanguages() {
  // The preferred version is preselected when offered.
  assert.equal(pickStreamLanguage(['VF', 'VOSTFR', 'VO'], 'VO'), 'VO');
  assert.equal(pickStreamLanguage(['VOSTFR', 'VF'], 'VF'), 'VF');
  // Otherwise the closest: original audio first for VO/VOSTFR fans.
  assert.equal(pickStreamLanguage(['VF', 'VOSTFR'], 'VO'), 'VOSTFR');
  assert.equal(pickStreamLanguage(['VF', 'VO'], 'VOSTFR'), 'VO');
  assert.equal(pickStreamLanguage(['VO', 'VOSTFR'], 'VF'), 'VOSTFR');
  assert.equal(pickStreamLanguage(['VF'], 'VO'), 'VF');
  // Unknown preference or versions: the usual order, then the first one.
  assert.equal(pickStreamLanguage(['VOSTFR', 'VF'], undefined), 'VF');
  assert.equal(pickStreamLanguage(['VJ'], 'VO'), 'VJ');
  assert.equal(pickStreamLanguage([], 'VF'), undefined);

  assert.equal(isPreferredStreamLanguage('VOSTFR'), true);
  assert.equal(isPreferredStreamLanguage('vf'), false);

  assert.equal(wantedAudioLanguage('VF'), 'fr');
  assert.equal(wantedAudioLanguage('VOSTFR'), 'orig');
  assert.equal(wantedAudioLanguage('VO'), 'orig');
  assert.equal(wantedAudioLanguage('VJ'), null);

  // Player tracks: French for VF, the first non-French one otherwise.
  assert.equal(chooseAudioTrack(['en', 'fr'], 'fr'), 1);
  assert.equal(chooseAudioTrack(['fra', 'eng'], 'orig'), 1);
  assert.equal(chooseAudioTrack(['fr-FR', 'en'], 'fr'), 0);
  assert.equal(chooseAudioTrack(['en', 'de'], 'fr'), -1, 'No French track: keep the player’s choice');
  assert.equal(chooseAudioTrack([undefined, 'fr'], 'orig'), -1, 'Unlabelled tracks are not guessed');
  assert.equal(chooseAudioTrack(['en', 'fr'], null), -1);
}
