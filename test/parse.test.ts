import assert from 'assert';
import bencodec from 'bencodec';
import crypto from 'crypto';
import { parse, TorrentParser } from '../src';
import { join } from 'path';

describe('Parse tests', () => {

	describe('Validation tests', () => {

		test('should throw error on string', () => {
			assert.throws(() => parse('https://testtracker-1.net/testtopic.php?t=1111111'));
			assert.throws(() => parse(bencodec.encode('https://testtracker-1.net/testtopic.php?t=1111111')));
		});

		test('should throw error on string', () => {
			assert.throws(() => parse(bencodec.encode([ 'https://testtracker-1.net/testtopic.php?t=1111111' ])));
		});

	});

	describe('"__proto__" key tests', () => {

		test('should ignore torrent fields from a "__proto__" dictionary', () => {
			const expected = parse('d4:infodee');
			const result = parse('d9:__proto__d8:announce1:a7:comment1:b4:infod4:name1:cee4:infodee');

			assert.deepStrictEqual(result, expected);
		});

		test('should ignore info from a "__proto__" dictionary', () => {
			assert.deepStrictEqual(parse('d9:__proto__d4:infod4:name1:a6:lengthi5eeee'), parse('de'));
		});

		test('should ignore info fields from a "__proto__" dictionary', () => {
			const info = 'd9:__proto__d6:lengthi5e4:name1:a12:piece lengthi1e6:pieces1:b7:privatei1eee';
			const result = parse(`d4:info${info}e`);

			assert.deepStrictEqual(result, {
				...parse('d4:infodee'),
				infoHash: crypto.createHash('sha1').update(info).digest('hex'),
			});
		});

		test('should ignore file fields from a "__proto__" dictionary', () => {
			const files = 'ld9:__proto__d6:lengthi5e4:pathl1:aeeed6:lengthi7e4:pathl1:beee';

			assert.deepStrictEqual(
				parse(`d4:infod5:files${files}ee`).files,
				[ { path: 'b', length: 7, offset: 0 } ]
			);
		});

		test('should parse own fields next to a "__proto__" string', () => {
			const info = 'd9:__proto__1:a4:name1:be';

			assert.deepStrictEqual(parse(`d9:__proto__1:a7:commentd9:__proto__1:ae4:info${info}e`), {
				...parse('d4:infodee'),
				name: 'b',
				infoHash: crypto.createHash('sha1').update(info).digest('hex'),
			});
		});

	});

	describe('Announce field tests', () => {

		test('should parse announce field', () => {
			const result = parse(bencodec.encode({ announce: 'https://testtracker-1.net/testtopic.php?t=1111111' }));
			assert.deepStrictEqual(result.announce, 'https://testtracker-1.net/testtopic.php?t=1111111');
		});

	});

	describe('AnnounceList field tests', () => {

		test('should parse announce list', () => {
			const announceList = [
				[ 'https://testtracker-1.net/testtopic.php?t=1111111' ],
				[ 'https://testtracker-2.net/testtopic.php?t=2222222' ],
				[ 'https://testtracker-3.net/testtopic.php?t=3333333' ],
			];
			const result = parse(bencodec.encode({ 'announce-list': announceList }));
			assert.deepStrictEqual(result.announceList, [
				'https://testtracker-1.net/testtopic.php?t=1111111',
				'https://testtracker-2.net/testtopic.php?t=2222222',
				'https://testtracker-3.net/testtopic.php?t=3333333',
			]);
		});

		test('should remove announce duplicates', () => {
			const announceList = [
				[ 'https://testtracker-1.net/testtopic.php?t=1111111' ],
				[ 'https://testtracker-1.net/testtopic.php?t=1111111' ],
				[ 'https://testtracker-2.net/testtopic.php?t=2222222' ],
				[ 'https://testtracker-2.net/testtopic.php?t=2222222' ],
				[ 'https://testtracker-3.net/testtopic.php?t=3333333' ],
				[ 'https://testtracker-3.net/testtopic.php?t=3333333' ],
			];
			const result = parse(bencodec.encode({ 'announce-list': announceList }));
			assert.deepStrictEqual(result.announceList, [
				'https://testtracker-1.net/testtopic.php?t=1111111',
				'https://testtracker-2.net/testtopic.php?t=2222222',
				'https://testtracker-3.net/testtopic.php?t=3333333',
			]);
		});

		test('should add announce to announceList', () => {
			const announceList = [
				[ 'https://testtracker-2.net/testtopic.php?t=2222222' ],
				[ 'https://testtracker-3.net/testtopic.php?t=3333333' ],
			];
			const result = parse(bencodec.encode({
				announce: 'https://testtracker-1.net/testtopic.php?t=1111111',
				'announce-list': announceList
			}));
			assert.deepStrictEqual(result.announceList, [
				'https://testtracker-1.net/testtopic.php?t=1111111',
				'https://testtracker-2.net/testtopic.php?t=2222222',
				'https://testtracker-3.net/testtopic.php?t=3333333',
			]);
		});

		test('should ignore malformed announce list entries', () => {
			const announceList = [
				1111111,
				'https://testtracker-1.net/testtopic.php?t=1111111',
				[ 2222222, 'https://testtracker-3.net/testtopic.php?t=3333333' ],
			];
			const result = parse(bencodec.encode({ 'announce-list': announceList }));
			assert.deepStrictEqual(result.announceList, [
				'https://testtracker-3.net/testtopic.php?t=3333333',
			]);
		});

	});

	describe('Comment field tests', () => {

		test('should parse comment field', () => {
			const result = parse(bencodec.encode({ comment: 'Test comment' }));
			assert.deepStrictEqual(result.comment, 'Test comment');
		});

	});

	describe('CreatedBy field tests', () => {

		test('should parse createdBy field', () => {
			const result = parse(bencodec.encode({ 'created by': 'isolomak' }));
			assert.deepStrictEqual(result.createdBy, 'isolomak');
		});

	});

	describe('CreatedAt field tests', () => {

		test('should parse createdAt field', () => {
			const result = parse(bencodec.encode({ 'creation date': 1585998070 }));
			assert.deepStrictEqual(result.createdAt, 1585998070);
		});

	});

	describe('Encoding field tests', () => {

		test('should parse encoding field', () => {
			const result = parse(bencodec.encode({ encoding: 'UTF-8' }));
			assert.deepStrictEqual(result.encoding, 'UTF-8');
		});

	});

	describe('Files field tests', () => {

		test('should parse files', () => {
			const result = parse(bencodec.encode({
				info: {
					files: [
						{
							length: 100500,
							path: [ 'test_file_1.txt' ]
						},
						{
							length: 500100,
							path: [ 'test_file_2.txt' ]
						},
					]
				}
			}));

			assert.deepStrictEqual(result.files.length, 2);

			assert.deepStrictEqual(result.files[0].length, 100500);
			assert.deepStrictEqual(result.files[1].length, 500100);

			assert.deepStrictEqual(result.files[0].path, 'test_file_1.txt');
			assert.deepStrictEqual(result.files[1].path, 'test_file_2.txt');
		});

		test('should skip invalid files', () => {
			const result = parse(bencodec.encode({
				info: {
					files: [
						Buffer.from('test_string'),
						{
							length: 100500,
							path: [ 'test_file_1.txt' ]
						},
						{
							length: 100500,
						},
						{
							path: [ 'test_file_2.txt' ]
						},
						{
							path: [ 100500 ],
							length: 100500,
						},
						{
							path: [ ],
							length: 100500,
						}
					]
				}
			}));

			assert.deepStrictEqual(result.files.length, 1);
			assert.deepStrictEqual(result.files[0].length, 100500);
			assert.deepStrictEqual(result.files[0].path, 'test_file_1.txt');
		});

		test('should add name and length to files for single file torrent', () => {
			const result = parse(bencodec.encode({
				info: {
					name: 'test_file.txt',
					length: 100500
				}
			}));

			assert.deepStrictEqual(result.files.length, 1);
			assert.deepStrictEqual(result.files[0].length, 100500);
			assert.deepStrictEqual(result.files[0].path, 'test_file.txt');
		});

		test('should not add invalid file to files for single file torrent', () => {
			const result = parse(bencodec.encode({
				info: {
					name: 100500,
					length: 100500
				}
			}));

			assert.deepStrictEqual(result.files.length, 0);
		});

		test('should parse nested files', () => {
			const result = parse(bencodec.encode({
				info: {
					files: [
						{
							length: 100500,
							path: [ 
								'folder',
								'nested_folder',
								'test_file_1.txt'
							]
						},
						{
							length: 500100,
							path: [
								'folder',
								'other_test_file.txt'
							]
						},
					]
				}
			}));

			assert.deepStrictEqual(result.files.length, 2);

			assert.deepStrictEqual(result.files[0].length, 100500);
			assert.deepStrictEqual(result.files[1].length, 500100);

			assert.deepStrictEqual(result.files[0].path, join('folder', 'nested_folder', 'test_file_1.txt'));
			assert.deepStrictEqual(result.files[1].path, join('folder', 'other_test_file.txt'));
		});

	});

	describe('InfoHash field tests', () => {

		test('should create infoHash from info', () => {
			const info = { };
			const result = parse(bencodec.encode({ info }));
			assert.deepStrictEqual(result.infoHash, crypto.createHash('sha1')
				.update(bencodec.encode(info))
				.digest('hex'));
		});

		describe('Original info bytes', () => {
			const sha1 = (data: Buffer | string) => crypto.createHash('sha1').update(data).digest('hex');

			test.each([
				[ 'unsorted keys', 'd4:name1:a6:lengthi5ee' ],
				[ 'a duplicate key', 'd4:name1:a4:name1:be' ],
				[ 'an integer above 2^53', 'd6:lengthi9007199254740993e4:name1:ae' ],
				[ 'an integer with leading zeros', 'd6:lengthi005e4:name1:ae' ],
				[ 'a fraction', 'd6:lengthi5.5e4:name1:ae' ],
				[ 'an integer with a plus sign', 'd6:lengthi+5e4:name1:ae' ],
				[ 'keys sorted by bytes', 'd4:name1:a3:\uff5ei1e4:\u{1f600}i1ee' ],
				[ 'nested lists and dictionaries', 'd5:filesld4:pathl1:bee3:fooled1:bi1e1:adeee4:name1:ae' ],
				[ 'an "info" key inside', 'd4:infod1:b0:1:a0:e4:name1:ae' ],
			])('should create infoHash for %s', (_, info) => {
				const torrent = `d7:comment4:info4:info${info}3:zzzi1ee`;

				assert.equal(parse(torrent).infoHash, sha1(info));
				assert.equal(parse(Buffer.from(torrent)).infoHash, sha1(info));
				assert.equal(new TorrentParser().parse(Buffer.from(torrent)).infoHash, sha1(info));
				// @ts-ignore - for testing purposes
				assert.equal(parse(Uint8Array.from(Buffer.from(torrent))).infoHash, sha1(info));
			});

			test('should create infoHash for a key that is not UTF-8', () => {
				const info = Buffer.from('d4:name1:a2:\xff\xfei1ee', 'latin1');

				assert.equal(
					parse(Buffer.concat([ Buffer.from('d4:info'), info, Buffer.from('e') ])).infoHash,
					sha1(info)
				);
			});

			test('should create infoHash from the last info, like the other fields', () => {
				const result = parse('d4:infod4:name1:a1:bi1ee4:infod4:name1:b1:ai1eee');

				assert.equal(result.name, 'b');
				assert.equal(result.infoHash, sha1('d4:name1:b1:ai1ee'));
			});

			test('should ignore bytes after the torrent', () => {
				assert.equal(parse('d4:infod4:name1:a1:bi1eee\n').infoHash, sha1('d4:name1:a1:bi1ee'));
			});

			test.each([
				[ 'a string without a colon', '4:name1:b1:a1cee', 'd1:a1:c4:name1:be' ],
				[ 'a string without a colon at the end', '1:al1beee', 'd1:al1:bee' ],
				[ 'a key without a colon', '4:name1:b1a1:cee', 'd1:a1:c4:name1:be' ],
				[ 'a key with an integer flag', '4:name1:bi1e:a1:cee', 'd1:a1:c4:name1:be' ],
				[ 'a colon after an integer', '4:name1:b1:ai1e:ee', 'd1:ai1e4:name1:be' ],
				[ 'an integer without an end', '4:name1:b1:ai1:ee', 'd1:ai1e4:name1:be' ],
			])('should create infoHash from the encoded info for %s', (_, fields, encodedInfo) => {
				assert.equal(parse(`d4:infod${fields}`).infoHash, sha1(encodedInfo));
			});
		});

	});

	describe('Name field tests', () => {

		test('should parse name field', () => {
			const result = parse(bencodec.encode({ info: { name: 'test_file.name.zip' } }));
			assert.deepStrictEqual(result.name, 'test_file.name.zip');
		});

	});

	describe('PieceLength field tests', () => {

		test('should parse piece length', () => {
			const result = parse(bencodec.encode({ info: { 'piece length': 32768 } }));
			assert.deepStrictEqual(result.pieceLength, 32768);
		});

	});

	describe('Pieces field tests', () => {

		test('should parse pieces', () => {
			const result = parse(bencodec.encode({
				info: {
					'piece length': 32768,
					pieces: Buffer.from('4d92fb3893cc6ed5fbd0392dda657459b4675605', 'hex')
				}
			}));
			assert.deepStrictEqual(result.pieces, [ Buffer.from('4d92fb3893cc6ed5fbd0392dda657459b4675605', 'hex') ]);
		});

		test('should split pieces', () => {
			const result = parse(bencodec.encode({
				info: {
					'piece length': 32768,
					pieces: Buffer.concat([
						Buffer.from('4d92fb3893cc6ed5fbd0392dda657459b4675605', 'hex'),
						Buffer.from('1234567890abcdef1234567890abcdef12345678', 'hex'),
					]) 
				}
			}));
			assert.deepStrictEqual(result.pieces, [
				Buffer.from('4d92fb3893cc6ed5fbd0392dda657459b4675605', 'hex'),
				Buffer.from('1234567890abcdef1234567890abcdef12345678', 'hex'),
			]);
		});

	});

	describe('Private field tests', () => {

		test('should return true if private', () => {
			const result = parse(bencodec.encode({ info: { private: 1 } }));
			assert.deepStrictEqual(result.private, true);
		});

		test('should return false if not private', () => {
			const result = parse(bencodec.encode({ info: { private: 0 } }));
			assert.deepStrictEqual(result.private, false);
		});

		test('should return null no private field', () => {
			const result = parse(bencodec.encode({ info: { } }));
			assert.deepStrictEqual(result.private, null);
		});

	});

	describe('Publisher field tests', () => {

		test('should parse publisher field', () => {
			const result = parse(bencodec.encode({ publisher: 'Faketracker' }));
			assert.deepStrictEqual(result.publisher, 'Faketracker');
		});

	});

	describe('PublisherUrl field tests', () => {

		test('should parse publisherUrl field', () => {
			const result = parse(bencodec.encode({ 'publisher-url': 'https://faketracker.com/announce' }));
			assert.deepStrictEqual(result.publisherUrl, 'https://faketracker.com/announce');
		});

	});

	describe('TotalLength tests', () => {

		test('should get total length of files', () => {
			const result = parse(bencodec.encode({
				info: {
					files: [
						{
							length: 100500,
							path: [ 'test_file_1.txt' ]
						},
						{
							length: 500100,
							path: [ 'test_file_2.txt' ]
						},
					]
				}
			}));

			assert.deepStrictEqual(result.totalLength, 100500 + 500100);
		});

		test('should get total length from length field if single file torrent', () => {
			const result = parse(bencodec.encode({
				info: {
					name: 'test_file.txt',
					length: 100500
				}
			}));

			assert.deepStrictEqual(result.totalLength, 100500);
		});

	});

});
