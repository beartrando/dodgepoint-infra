import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';

import { findRelease } from './release-wait.js';

test('findRelease без version-code возвращает первый релиз', () => {
  const releases = [
    { status: 'completed', versionCodes: ['10'] },
    { status: 'completed', versionCodes: ['9'] },
  ];
  assert.equal(findRelease(releases)?.versionCodes?.[0], '10');
});

test('findRelease по version-code находит нужный релиз', () => {
  const releases = [
    { status: 'completed', versionCodes: ['10'] },
    { status: 'completed', versionCodes: ['11', '12'] },
  ];
  assert.equal(findRelease(releases, 11)?.status, 'completed');
  assert.equal(findRelease(releases, 99), undefined);
});

test('findRelease на пустом треке возвращает undefined', () => {
  assert.equal(findRelease([]), undefined);
  assert.equal(findRelease([], 1), undefined);
});
