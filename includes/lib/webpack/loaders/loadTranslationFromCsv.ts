import fs from 'fs';
import path from 'path';
import { CONSTANTS } from '../../helpers.js';
import { error } from '../../log/logger.js';
import { getConfig } from '../../util/getConfig.js';
import { readCsvFile } from '../../util/readCsvFile.js';

/**
 * All translations in the csv files of these folders. A folder that doesn't
 * exist is skipped. When two folders translate the same text, the last wins.
 */
export async function readTranslationFolders(
  folders: string[]
): Promise<Record<string, string>> {
  const results: Record<string, string> = {};
  for (const folder of folders) {
    if (!fs.existsSync(folder)) {
      continue;
    }
    const files = await fs.promises.readdir(folder);
    const csvFiles = files.filter((file) => path.extname(file) === '.csv');
    const fileDataList = await Promise.all(
      csvFiles.map((file) => readCsvFile<string>(path.join(folder, file)))
    );
    fileDataList.forEach((fileData) => Object.assign(results, fileData));
  }
  return results;
}

/**
 * The translations of the shop's language: those that enabled plugins bring
 * along in `translations/<language>/`, and the shop's own in
 * `content/translations/<language>/`, which can replace a plugin's.
 */
export async function loadCsvTranslationFiles(): Promise<
  Record<string, string>
> {
  try {
    const language = getConfig('shop.language', 'en');
    // Imported here, because the extension loader needs the database settings
    // and this file is also loaded by code that has none, such as unit tests
    const { getEnabledExtensions } = await import(
      '../../../bin/extension/index.js'
    );
    return await readTranslationFolders([
      ...getEnabledExtensions().map((extension) =>
        path.resolve(
          CONSTANTS.ROOTPATH,
          extension.resolve,
          'translations',
          language
        )
      ),
      path.resolve(CONSTANTS.ROOTPATH, 'content', 'translations', language)
    ]);
  } catch (err) {
    error(err);
    return {};
  }
}
