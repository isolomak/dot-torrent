import assert from 'assert';
import bencodec from 'bencodec';
import { BencodeDictionary } from 'bencodec/lib/types';
import { execFileSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { create, TorrentGenerator } from '../src';

const deleteFolderRecursively = (filePath: string) => {
	if (fs.existsSync(filePath)) {
		fs.readdirSync(filePath).forEach(file => {
			const curPath = path.join(filePath, file);
			if (fs.lstatSync(curPath).isDirectory()) {
				deleteFolderRecursively(curPath);
			}
			else {
				fs.unlinkSync(curPath);
			}
		});
		fs.rmdirSync(filePath);
	}
};

describe('Create torrent file tests', () => {
	const DUMP_FOLDER = './test/dump';
	const OUT_PATH = './test/dump/test.torrent';

	beforeAll(() => {
		if (!fs.existsSync(DUMP_FOLDER)) {
			fs.mkdirSync(DUMP_FOLDER);
		}
	});

	test('dump folder should be created', () => {
		assert.equal(fs.existsSync(DUMP_FOLDER), true);
	});

	describe('Validation tests', () => {

		test('should throw error if outPath is invalid', async () => {
			let f = () => { };
			try {
				await create({ announceList: [], source: './test/testSources/directorySource' }, '/someRandom/directory/on/the/system');
			}
			catch (err) {
				f = () => { throw err; };
			}
			finally {
				assert.throws(f);
			}
		});

		test('should throw error if a source file can not be read', async () => {
			const sourcePath = path.join(DUMP_FOLDER, 'removed.txt');
			fs.writeFileSync(sourcePath, 'content');

			const generator = new TorrentGenerator({ announceList: [], source: sourcePath });
			fs.unlinkSync(sourcePath);

			await assert.rejects(generator.create(OUT_PATH), { code: 'ENOENT' });
		});

		describe('Open files', () => {

			const isOpen = (filePath: string) => {
				const { dev, ino } = fs.statSync(filePath);

				return fs.readdirSync('/dev/fd').some(fd => {
					try {
						const stats = fs.fstatSync(Number(fd));
						return stats.dev === dev && stats.ino === ino;
					}
					catch {
						return false;
					}
				});
			};

			test('should close source files', async () => {
				const sourcePath = path.join(DUMP_FOLDER, 'closed.txt');
				fs.writeFileSync(sourcePath, 'content');

				const fd = fs.openSync(sourcePath, 'r');
				assert.equal(isOpen(sourcePath), true);
				fs.closeSync(fd);

				await create({ announceList: [], source: sourcePath }, OUT_PATH);

				assert.equal(isOpen(sourcePath), false);
			});

			test('should close a source file after a read error', async () => {
				const sourcePath = path.join(DUMP_FOLDER, 'closedAfterError');
				fs.writeFileSync(sourcePath, 'content');

				const generator = new TorrentGenerator({ announceList: [], source: sourcePath });
				fs.unlinkSync(sourcePath);
				fs.mkdirSync(sourcePath);

				await assert.rejects(generator.create(OUT_PATH), { code: 'EISDIR', syscall: 'read' });

				assert.equal(isOpen(sourcePath), false);
			});

		});

		describe('Named pipes', () => {
			const PIPE_PATH = path.resolve(DUMP_FOLDER, 'withPipe', 'pipe');

			beforeAll(() => {
				fs.mkdirSync(path.dirname(PIPE_PATH));
				execFileSync('mkfifo', [ PIPE_PATH ]);
			});

			test('should reject if the source is not a file or a directory', async () => {
				await assert.rejects(
					create({ announceList: [], source: PIPE_PATH }, OUT_PATH),
					{ code: 'EINVAL', message: `EINVAL: not a file or a directory '${PIPE_PATH}'` }
				);
			});

			test('should reject if a directory has something else than files and directories', async () => {
				await assert.rejects(
					create({ announceList: [], source: path.dirname(PIPE_PATH) }, OUT_PATH),
					{ code: 'EINVAL', message: `EINVAL: not a file or a directory '${PIPE_PATH}'` }
				);
			});

		});

		test('should reject if outPath is not provided', async () => {
			await assert.rejects(
				// @ts-ignore - for testing purposes
				create({ announceList: [], source: './test/testSources/directorySource' }),
				{ code: 'ERR_INVALID_ARG_TYPE' }
			);
		});

		test('should reject if a field can not be encoded', async () => {
			await assert.rejects(
				create({
					announceList: [],
					// @ts-ignore - for testing purposes
					comment: () => 'comment',
					source: './test/testSources/directorySource',
				},     OUT_PATH),
				{ message: 'function is unsupported type.' }
			);
		});

	});

	describe('Announce tests', () => {

		test('should create "announce" field from first item of an announceList', async () => {
			const announceList = [
				'https://testtracker-1.net/testtopic.php?t=1111111',
				'https://testtracker-2.net/testtopic.php?t=2222222',
				'https://testtracker-3.net/testtopic.php?t=3333333',
			];

			await create({
				announceList,
				source: './test/testSources/directorySource',
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;

			assert.deepStrictEqual(
				result.announce,
				Buffer.from(announceList[0])
			);
		});

		test('should not create "announce" if "announce-list" is empty', async () => {
			const announceList: Array<string> = [];

			await create({
				announceList,
				source: './test/testSources/directorySource',
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;

			assert.deepStrictEqual(
				result.announce,
				undefined,
			);
		});

	});

	describe('AnnounceList tests', () => {

		test('should create "announce-list" field', async () => {
			await create({
				announceList: [
					'https://testtracker-1.net/testtopic.php?t=1111111',
					'https://testtracker-2.net/testtopic.php?t=2222222',
					'https://testtracker-3.net/testtopic.php?t=3333333',
				],
				source: './test/testSources/directorySource',
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;

			assert.deepStrictEqual(
				result['announce-list'],
				[
					[ Buffer.from('https://testtracker-1.net/testtopic.php?t=1111111') ],
					[ Buffer.from('https://testtracker-2.net/testtopic.php?t=2222222') ],
					[ Buffer.from('https://testtracker-3.net/testtopic.php?t=3333333') ],
				]
			);
		});

		test('should create empty "announce-list"', async () => {
			await create({
				announceList: [],
				source: './test/testSources/directorySource',
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;

			assert.deepStrictEqual(
				result['announce-list'],
				[]
			);
		});

		test('should create empty "announce-list" for string value', async () => {
			await create({
				// @ts-ignore - for testing purposes
				announceList: 'string',
				source: './test/testSources/directorySource',
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;

			assert.deepStrictEqual(
				result['announce-list'],
				[]
			);
		});

	});

	describe('Comment tests', () => {

		test('should create "comment" field', async () => {
			const comment = 'Test comment';

			await create({
				announceList: [],
				comment,
				source: './test/testSources/directorySource',
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;

			assert.deepStrictEqual(
				result.comment,
				Buffer.from(comment)
			);
		});

		test('should not create "comment" field if not provided', async () => {
			await create({
				announceList: [],
				source: './test/testSources/directorySource',
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;

			assert.deepStrictEqual(
				result.comment,
				undefined
			);
		});

	});

	describe('CreatedBy tests', () => {

		test('should create "created by" field', async () => {
			await create({
				announceList: [],
				source: './test/testSources/directorySource',
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;

			assert.deepStrictEqual(
				result['created by'],
				Buffer.from('https://www.npmjs.com/package/dot-torrent')
			);
		});

	});

	describe('CreationDate tests', () => {

		test('should create "creation date" field', async () => {
			await create({
				announceList: [],
				source: './test/testSources/directorySource',
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;

			assert.deepStrictEqual(
				typeof result['creation date'],
				'number'
			);
		});

	});

	describe('Encoding tests', () => {

		test('should create "encoding" field', async () => {
			await create({
				announceList: [],
				source: './test/testSources/directorySource',
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;

			assert.deepStrictEqual(
				result.encoding,
				Buffer.from('UTF-8')
			);
		});

	});

	describe('Files tests', () => {

		test('should parse source directory and create "files" field', async () => {
			await create({
				announceList: [],
				source: './test/testSources/directorySource',
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;
			const resultInfo = result.info as BencodeDictionary;

			assert.deepStrictEqual(
				resultInfo.files,
				[
					{ length: 61372, path: [ Buffer.from('file_1.txt') ] },
					{ length: 61372, path: [ Buffer.from('subDirectory'), Buffer.from('file_2.txt') ] },
				]
			);
		});

		test('should not create "files" field for single file torrent', async () => {
			await create({
				announceList: [],
				source: './test/testSources/directorySource/file_1.txt',
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;
			const resultInfo = result.info as BencodeDictionary;

			assert.equal('files' in resultInfo, false);
		});

		test('should split nested paths with Windows separators', async () => {
			const { posix } = path;
			let createOnWindows = create;

			jest.isolateModules(() => {
				jest.doMock('path', () => ({
					...posix,
					sep: '\\',
					relative: (from: string, to: string) => posix.relative(from, to).split('/').join('\\'),
				}));
				createOnWindows = require('../src').create;
				jest.dontMock('path');
			});

			await createOnWindows({
				announceList: [],
				source: './test/testSources/directorySource',
			},                    OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;
			const resultInfo = result.info as BencodeDictionary;

			assert.deepStrictEqual(
				resultInfo.files,
				[
					{ length: 61372, path: [ Buffer.from('file_1.txt') ] },
					{ length: 61372, path: [ Buffer.from('subDirectory'), Buffer.from('file_2.txt') ] },
				]
			);
		});

		test('should set zero length for an empty file in a directory', async () => {
			const sourcePath = path.join(DUMP_FOLDER, 'withEmptyFile');
			fs.mkdirSync(sourcePath);
			fs.writeFileSync(path.join(sourcePath, 'a.txt'), '');
			fs.writeFileSync(path.join(sourcePath, 'b.txt'), 'content');

			await create({
				announceList: [],
				source: sourcePath,
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;
			const resultInfo = result.info as BencodeDictionary;

			assert.deepStrictEqual(
				resultInfo.files,
				[
					{ length: 0, path: [ Buffer.from('a.txt') ] },
					{ length: 7, path: [ Buffer.from('b.txt') ] },
				]
			);
		});

		test('should create "files" field for a directory with one file', async () => {
			const sourcePath = path.join(DUMP_FOLDER, 'oneFile');
			fs.mkdirSync(sourcePath);
			fs.writeFileSync(path.join(sourcePath, 'a.txt'), 'content');

			await create({
				announceList: [],
				source: sourcePath,
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;
			const resultInfo = result.info as BencodeDictionary;

			assert.deepStrictEqual(
				resultInfo.files,
				[
					{ length: 7, path: [ Buffer.from('a.txt') ] },
				]
			);
			assert.equal('length' in resultInfo, false);
		});

		test('should create the same info if the source is a link to a directory', async () => {
			const sourcePath = './test/testSources/directorySource';
			const linkPath = path.join(DUMP_FOLDER, 'directorySource');
			fs.symlinkSync(path.resolve(sourcePath), linkPath);

			await create({ announceList: [], source: sourcePath }, OUT_PATH);
			const expected = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;

			await create({ announceList: [], source: linkPath }, OUT_PATH);
			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;

			assert.deepStrictEqual(result.info, expected.info);
		});

		describe('Output file in a source', () => {
			const SOURCE_PATH = path.join(DUMP_FOLDER, 'withOutput');
			const INNER_OUT_PATH = path.join(SOURCE_PATH, 'nested', 'b.torrent');

			beforeAll(() => {
				fs.mkdirSync(path.dirname(INNER_OUT_PATH), { recursive: true });
				fs.writeFileSync(path.join(SOURCE_PATH, 'a.txt'), 'content');
				fs.writeFileSync(path.join(SOURCE_PATH, 'nested', 'c.txt'), 'content');
				fs.symlinkSync(path.resolve(SOURCE_PATH), path.join(DUMP_FOLDER, 'linkToWithOutput'));
			});

			test.each([
				[ 'the same path', INNER_OUT_PATH ],
				[ 'an absolute path', path.resolve(INNER_OUT_PATH) ],
				[ 'a path with a link', path.join(DUMP_FOLDER, 'linkToWithOutput', 'nested', 'b.torrent') ],
			])('should create the same info again for %s', async (_, outPath) => {
				fs.rmSync(INNER_OUT_PATH, { force: true });

				await create({ announceList: [], source: SOURCE_PATH }, outPath);
				const expected = bencodec.decode(fs.readFileSync(outPath)) as BencodeDictionary;

				await create({ announceList: [], source: SOURCE_PATH }, outPath);
				const result = bencodec.decode(fs.readFileSync(outPath)) as BencodeDictionary;

				assert.deepStrictEqual((result.info as BencodeDictionary).files, [
					{ length: 7, path: [ Buffer.from('a.txt') ] },
					{ length: 7, path: [ Buffer.from('nested'), Buffer.from('c.txt') ] },
				]);
				assert.deepStrictEqual(result.info, expected.info);
			});

			test('should leave out the output file only for the call that writes it', async () => {
				const sourcePath = path.join(DUMP_FOLDER, 'withTwoOutputs');
				const outPaths = [ 'a.torrent', 'b.torrent' ].map(name => path.join(sourcePath, name));
				fs.mkdirSync(sourcePath);
				fs.writeFileSync(outPaths[0], 'old a');
				fs.writeFileSync(outPaths[1], 'old content b');
				const generator = new TorrentGenerator({ announceList: [], source: sourcePath });

				await generator.create(OUT_PATH);
				const all = (bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary).info as BencodeDictionary;

				assert.deepStrictEqual(all.files, [
					{ length: 5, path: [ Buffer.from('a.torrent') ] },
					{ length: 13, path: [ Buffer.from('b.torrent') ] },
				]);

				await Promise.all([ generator.create(outPaths[0]), generator.create(OUT_PATH) ]);

				const info = (bencodec.decode(fs.readFileSync(outPaths[0])) as BencodeDictionary).info as BencodeDictionary;

				assert.deepStrictEqual(info.files, [ { length: 13, path: [ Buffer.from('b.torrent') ] } ]);
				assert.deepStrictEqual(
					info.pieces,
					crypto.createHash('sha1').update('old content b').digest()
				);
			});

			test('should choose the piece length without the old output', async () => {
				const sourcePath = path.join(DUMP_FOLDER, 'withLargeOutput');
				const outPath = path.join(sourcePath, 'b.torrent');
				fs.mkdirSync(sourcePath);
				fs.writeFileSync(path.join(sourcePath, 'a.bin'), '');
				fs.truncateSync(path.join(sourcePath, 'a.bin'), 32 * 1024 * 1024);
				fs.writeFileSync(outPath, '');
				fs.truncateSync(outPath, 64 * 1024 * 1024);

				await create({ announceList: [], source: sourcePath }, outPath);

				const result = bencodec.decode(fs.readFileSync(outPath)) as BencodeDictionary;

				assert.equal((result.info as BencodeDictionary)['piece length'], 32768);
			});

			test('should reject and keep the source if it is the output file', async () => {
				const sourcePath = path.join(DUMP_FOLDER, 'sourceAndOutput.txt');
				const linkPath = path.join(DUMP_FOLDER, 'linkToSourceAndOutput.txt');
				fs.writeFileSync(sourcePath, 'content');
				fs.symlinkSync(path.resolve(sourcePath), linkPath);

				for (const outPath of [ sourcePath, linkPath ]) {
					await assert.rejects(
						create({ announceList: [], source: sourcePath }, outPath),
						{ code: 'EINVAL', message: `EINVAL: output file is the source '${sourcePath}'` }
					);
				}

				assert.equal(fs.readFileSync(sourcePath, 'utf-8'), 'content');
			});

		});

		describe('Links in a directory', () => {
			const TARGET_PATH = path.join(DUMP_FOLDER, 'linkTargets');

			const createWithLinks = async (name: string, links: Record<string, string>) => {
				const sourcePath = path.join(DUMP_FOLDER, name);
				fs.mkdirSync(sourcePath);

				for (const link of Object.keys(links)) {
					fs.symlinkSync(path.resolve(links[link]), path.join(sourcePath, link));
				}

				await create({ announceList: [], source: sourcePath }, OUT_PATH);

				return (bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary).info as BencodeDictionary;
			};

			beforeAll(() => {
				fs.mkdirSync(TARGET_PATH);
				fs.writeFileSync(path.join(TARGET_PATH, 'target.txt'), 'content');
			});

			test('should use the target size for a link to a file', async () => {
				const info = await createWithLinks('fileLink', { 'link.txt': path.join(TARGET_PATH, 'target.txt') });

				assert.deepStrictEqual(info.files, [ { length: 7, path: [ Buffer.from('link.txt') ] } ]);
				assert.deepStrictEqual(info.pieces, Buffer.from('040f06fd774092478d450774f5ba30c5da78acc8', 'hex'));
			});

			test('should collect files from every link to the same directory', async () => {
				const info = await createWithLinks('directoryLinks', { a: TARGET_PATH, b: TARGET_PATH });

				assert.deepStrictEqual(info.files, [
					{ length: 7, path: [ Buffer.from('a'), Buffer.from('target.txt') ] },
					{ length: 7, path: [ Buffer.from('b'), Buffer.from('target.txt') ] },
				]);
			});

			test('should reject if a link is broken', async () => {
				await assert.rejects(
					createWithLinks('brokenLink', { link: path.join(TARGET_PATH, 'missing') }),
					{ code: 'ENOENT', message: `ENOENT: broken link '${path.resolve(DUMP_FOLDER, 'brokenLink', 'link')}'` }
				);
			});

			test('should reject if a link leads to its parent directory', async () => {
				await assert.rejects(
					createWithLinks('parentLink', {
						a: path.join(DUMP_FOLDER, 'parentLink'),
						b: path.join(DUMP_FOLDER, 'parentLink'),
					}),
					{ code: 'ELOOP', message: `ELOOP: link to a parent directory '${path.resolve(DUMP_FOLDER, 'parentLink', 'a')}'` }
				);
			});

			test('should reject if links in two directories lead to each other', async () => {
				const otherPath = path.join(DUMP_FOLDER, 'otherDirectory');
				fs.mkdirSync(otherPath);
				fs.symlinkSync(path.resolve(DUMP_FOLDER, 'crossLinks'), path.join(otherPath, 'back'));

				await assert.rejects(
					createWithLinks('crossLinks', { other: otherPath }),
					{ code: 'ELOOP', message: `ELOOP: link to a parent directory '${path.resolve(DUMP_FOLDER, 'crossLinks', 'other', 'back')}'` }
				);
			});

		});

	});

	describe('Length tests', () => {

		test('should create "length" field for single file torrent', async () => {
			await create({
				announceList: [],
				source: './test/testSources/directorySource/file_1.txt',
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;
			const resultInfo = result.info as BencodeDictionary;

			assert.deepStrictEqual(
				resultInfo.length,
				61372
			);
		});

		test('should not create "length" field for multiple file torrent', async () => {
			await create({
				announceList: [],
				source: './test/testSources/directorySource',
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;
			const resultInfo = result.info as BencodeDictionary;

			assert.deepStrictEqual(
				resultInfo.length,
				undefined
			);
		});

		test('should use the target size if the source is a link to a file', async () => {
			const linkPath = path.join(DUMP_FOLDER, 'link.txt');
			fs.symlinkSync(path.resolve('./test/testSources/directorySource/file_1.txt'), linkPath);

			await create({
				announceList: [],
				source: linkPath,
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;
			const resultInfo = result.info as BencodeDictionary;

			assert.deepStrictEqual(
				resultInfo.length,
				61372
			);
		});

		test('should not create "length" field for empty directory', async () => {
			const emptyPath = path.join(DUMP_FOLDER, 'empty');
			fs.mkdirSync(emptyPath);

			await create({
				announceList: [],
				source: emptyPath,
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;
			const resultInfo = result.info as BencodeDictionary;

			assert.deepStrictEqual(
				resultInfo.length,
				undefined
			);
		});

	});

	describe('Name tests', () => {

		test('should create "name" field from provided name', async () => {
			const name = 'TestName';

			await create({
				announceList: [],
				name,
				source: './test/testSources/directorySource/file_1.txt',
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;
			const resultInfo = result.info as BencodeDictionary;

			assert.deepStrictEqual(
				resultInfo.name,
				Buffer.from(name)
			);
		});

		test('should create "name" field from source basename if name is not privaded', async () => {
			await create({
				announceList: [],
				source: './test/testSources/directorySource',
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;
			const resultInfo = result.info as BencodeDictionary;

			assert.deepStrictEqual(
				resultInfo.name,
				Buffer.from('directorySource')
			);
		});

		describe('Relative sources', () => {
			const BASE_PATH = path.resolve(DUMP_FOLDER, 'relativeSources');
			const NAME_OUT_PATH = path.resolve(OUT_PATH);
			const initialPath = process.cwd();

			const createInfo = async (source: string, name?: string) => {
				await create({ announceList: [], name, source }, NAME_OUT_PATH);

				return (bencodec.decode(fs.readFileSync(NAME_OUT_PATH)) as BencodeDictionary).info as BencodeDictionary;
			};

			beforeAll(() => {
				fs.mkdirSync(path.join(BASE_PATH, 'parent', 'child'), { recursive: true });
				fs.writeFileSync(path.join(BASE_PATH, 'parent', 'child', 'a.txt'), 'content');
				fs.symlinkSync(path.join(BASE_PATH, 'parent', 'child'), path.join(BASE_PATH, 'link'));
				process.chdir(path.join(BASE_PATH, 'parent', 'child'));
			});

			afterAll(() => {
				process.chdir(initialPath);
			});

			test.each([
				[ '.', 'child' ],
				[ './', 'child' ],
				[ '..', 'parent' ],
				[ '../', 'parent' ],
				[ '../child/.', 'child' ],
				[ '../child/..', 'parent' ],
				[ '../../link/.', 'link' ],
				[ '../../link', 'link' ],
				[ '../child/', 'child' ],
				[ 'a.txt', 'a.txt' ],
			])('should create "name" field for source "%s"', async (source, name) => {
				assert.deepStrictEqual((await createInfo(source)).name, Buffer.from(name));
			});

			test('should keep the provided name', async () => {
				assert.deepStrictEqual((await createInfo('.', '..')).name, Buffer.from('..'));
			});

			test('should collect files of the named directory if the source ends with ".." after a link', async () => {
				const info = await createInfo('../../link/..');

				assert.deepStrictEqual(info.name, Buffer.from('relativeSources'));
				assert.deepStrictEqual(info.files, [
					{ length: 7, path: [ Buffer.from('link'), Buffer.from('a.txt') ] },
					{ length: 7, path: [ Buffer.from('parent'), Buffer.from('child'), Buffer.from('a.txt') ] },
				]);
			});

			test('should reject an empty source', async () => {
				await assert.rejects(createInfo(''), { code: 'ENOENT' });
			});

		});

	});

	describe('PieceLength tests', () => {

		test('should create "piece length" field', async () => {
			await create({
				announceList: [],
				source: './test/testSources/directorySource',
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;
			const resultInfo = result.info as BencodeDictionary;

			assert.deepStrictEqual(
				resultInfo['piece length'],
				16384
			);
		});

	});

	describe('Pieces tests', () => {

		test('should create "pieces" field', async () => {
			await create({
				announceList: [],
				source: './test/testSources/directorySource',
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;
			const resultInfo = result.info as BencodeDictionary;

			assert.deepStrictEqual(
				resultInfo.pieces,
				Buffer.from(
					'ad94bc52e5ff7282c34975e31e90b45b0fdbbc4d590d9b1882c45d1770934bcd5ffd9cb413d44b66eb943d44262d065ae9fbf014cfb4297b58ea85c30ec0745314c6ec17a61a11f6ec6e1c3ff074a259b7c9b586fef0f1a1748b721a1e4b878d09934434b21a5dbcf3c707be7df9a1d410345f1ff7529efc4fa9a4f617032f1abb8c9127ccb4719a546968175d13e9ebdb1bc0f53f23cb52c683616d30e5d50a',
					'hex'
				)
			);
		});

		test('should create "pieces" field for single file torrent', async () => {
			await create({
				announceList: [],
				source: './test/testSources/directorySource/file_1.txt',
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;
			const resultInfo = result.info as BencodeDictionary;

			assert.deepStrictEqual(
				resultInfo.pieces,
				Buffer.from(
					'ad94bc52e5ff7282c34975e31e90b45b0fdbbc4d590d9b1882c45d1770934bcd5ffd9cb413d44b66eb943d44262d065ae9fbf014cfb4297b58ea85c365ec23f0ef1d0533874937b4ae40a5982830c531',
					'hex'
				)
			);
		});

		test('should not create an empty piece if the size is a multiple of the piece length', async () => {
			const sourcePath = path.join(DUMP_FOLDER, 'twoPieces.txt');
			fs.writeFileSync(sourcePath, Buffer.alloc(32768, 'dot-torrent'));

			await create({ announceList: [], source: sourcePath }, OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;
			const resultInfo = result.info as BencodeDictionary;

			assert.deepStrictEqual(
				resultInfo.pieces,
				Buffer.from('f779d5468139661a4d7db1162e77c3fd0e38a70612fe656b6f77ce2e3ccc6b458ae8379f76811105', 'hex')
			);
		});

		test('should create pieces across file borders', async () => {
			const sourcePath = path.join(DUMP_FOLDER, 'fileBorders');
			fs.mkdirSync(sourcePath);
			[ 16384, 1, 0, 200000, 20000 ].forEach((size, index) => {
				fs.writeFileSync(path.join(sourcePath, `${index}.txt`), Buffer.alloc(size, 'dot-torrent'));
			});

			await create({ announceList: [], source: sourcePath }, OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;
			const pieces = (result.info as BencodeDictionary).pieces as Buffer;

			assert.equal(pieces.length, 15 * 20);
			assert.equal(
				crypto.createHash('sha1').update(pieces).digest('hex'),
				'b27b9a45e00295114fe11c77d4594b1c9279a90c'
			);
		});

		test('should create the same "pieces" field if called in parallel', async () => {
			const generator = new TorrentGenerator({ announceList: [], source: './test/testSources/directorySource' });
			const outPaths = [ OUT_PATH, path.join(DUMP_FOLDER, 'parallel.torrent') ];

			await generator.create(OUT_PATH);
			const expected = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;

			await Promise.all(outPaths.map(async outPath => generator.create(outPath)));

			for (const outPath of outPaths) {
				const result = bencodec.decode(fs.readFileSync(outPath)) as BencodeDictionary;
				assert.deepStrictEqual(result.info, expected.info);
			}
		});

		test('should create the same "pieces" field if called twice', async () => {
			const generator = new TorrentGenerator({ announceList: [], source: './test/testSources/directorySource' });

			await generator.create(OUT_PATH);
			const expected = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;

			await generator.create(OUT_PATH);
			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;

			assert.deepStrictEqual(result.info, expected.info);
		});

	});


	describe('Private tests', () => {

		test('should create "private" field with default value false (0)', async () => {
			await create({
				announceList: [],
				source: './test/testSources/directorySource',
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;
			const resultInfo = result.info as BencodeDictionary;

			assert.deepStrictEqual(
				resultInfo.private,
				0
			);
		});

		test('should create "private" field with true (1) value', async () => {
			await create({
				announceList: [],
				source: './test/testSources/directorySource',
				private: true
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;
			const resultInfo = result.info as BencodeDictionary;

			assert.deepStrictEqual(
				resultInfo.private,
				1
			);
		});

		test('should create "private" field with false (0) value', async () => {
			await create({
				announceList: [],
				source: './test/testSources/directorySource',
				private: false
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;
			const resultInfo = result.info as BencodeDictionary;

			assert.deepStrictEqual(
				resultInfo.private,
				0
			);
		});

	});

	describe('Publisher tests', () => {

		test('should create "publisher" field', async () => {
			const publisher = 'isolomak';

			await create({
				announceList: [],
				publisher,
				source: './test/testSources/directorySource',
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;

			assert.deepStrictEqual(
				result.publisher,
				Buffer.from(publisher)
			);
		});

		test('should not create "publisher" field if not provided', async () => {
			await create({
				announceList: [],
				source: './test/testSources/directorySource',
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;

			assert.deepStrictEqual(
				result.publisher,
				undefined
			);
		});

	});

	describe('PublisherUrl tests', () => {

		test('should create "publisher-url" field', async () => {
			const publisherUrl = 'http://test-url.com';

			await create({
				announceList: [],
				publisherUrl,
				source: './test/testSources/directorySource',
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;

			assert.deepStrictEqual(
				result['publisher-url'],
				Buffer.from(publisherUrl)
			);
		});

		test('should not create "publisher-url" field if not provided', async () => {
			await create({
				announceList: [],
				source: './test/testSources/directorySource',
			},           OUT_PATH);

			const result = bencodec.decode(fs.readFileSync(OUT_PATH)) as BencodeDictionary;

			assert.deepStrictEqual(
				result['publisher-url'],
				undefined
			);
		});

	});

	afterAll(() => {
		deleteFolderRecursively(DUMP_FOLDER);
	});

});
