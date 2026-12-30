import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { readTranslationFolders } from '../../loaders/loadTranslationFromCsv.js';

describe('readTranslationFolders', () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'translations-'));
    fs.mkdirSync(path.join(root, 'plugin'));
    fs.mkdirSync(path.join(root, 'shop'));
    fs.writeFileSync(path.join(root, 'plugin', 'plugin.csv'), 'Dates,Data\n"Yes, please","Ja, graag"\n');
    fs.writeFileSync(path.join(root, 'plugin', 'notes.txt'), 'Dates,Wrong\n');
    fs.writeFileSync(path.join(root, 'shop', 'general.csv'), 'Dates,Datums\n');
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true });
  });

  it("reads a plugin's translations, and lets the shop's own replace them", async () => {
    const translations = await readTranslationFolders([path.join(root, 'plugin'), path.join(root, 'shop')]);
    expect(translations).toEqual({ Dates: 'Datums', 'Yes, please': 'Ja, graag' });
  });

  it('skips a folder that does not exist', async () => {
    expect(await readTranslationFolders([path.join(root, 'none')])).toEqual({});
  });
});
