import bencodec from 'bencodec';
import { BencodeDictionary } from 'bencodec/lib/types';
import fs from 'fs';
import path from 'path';
import { ICreateTorrentParams, ISourceFileInfo } from '../types';
import PieceCollector from './PieceCollector';
import SourceParser from './SourceParser';

/**
 * Check if the source is a file: only then is relativePath empty
 */
function isSingleFile(files: Array<ISourceFileInfo>): boolean {
	return files.length === 1 && !files[0].relativePath;
}

/**
 * Get path without links, or null if there is no such file
 */
function getRealPath(filePath: string): string | null {
	try {
		return fs.realpathSync.native(filePath);
	}
	catch {
		return null;
	}
}

/**
 * Leave out the output file: its content is replaced by the torrent
 */
function excludeOutput(files: Array<ISourceFileInfo>, outPath: string): Array<ISourceFileInfo> {
	const realOutPath = getRealPath(outPath);

	return realOutPath
		? files.filter(file => getRealPath(file.fullPath) !== realOutPath)
		: files;
}

export default class TorrentGenerator {

	private _parameters: ICreateTorrentParams;
	private _torrent: BencodeDictionary;
	private _torrentInfo: BencodeDictionary;
	private _pieceCollector: PieceCollector;
	private _sourceParser: SourceParser;

	/**
	 * Constructor
	 */
	constructor(parameters: ICreateTorrentParams) {
		this._parameters = parameters;
		this._torrent = { };
		this._torrentInfo = { };

		this._sourceParser = new SourceParser(this._parameters.source);
		this._pieceCollector = new PieceCollector(
			this._sourceParser.getFilePathList(),
			this._sourceParser.getTotalFilesSize()
		);
	}

	/**
	 * Create torrent file
	 */
	public async create(outPath: string): Promise<boolean> {
		// TODO: validate mandatory fields

		const sourceFiles = this._sourceParser.getFiles();
		const files = excludeOutput(sourceFiles, outPath);

		if (isSingleFile(sourceFiles) && !files.length) {
			throw Object.assign(
				new Error(`EINVAL: output file is the source '${this._parameters.source}'`),
				{ code: 'EINVAL' }
			);
		}

		const pieceCollector = files.length === sourceFiles.length
			? this._pieceCollector
			: new PieceCollector(
				files.map(file => file.fullPath),
				files.reduce((total, file) => total + file.length, 0)
			);

		this._announce();
		this._announceList();
		this._comment();
		this._createdBy();
		this._creationDate();
		this._encoding();
		this._name();
		this._private();
		this._publisher();
		this._publisherUrl();

		await pieceCollector.collectFromFiles();

		// Parallel calls share _torrentInfo: do not await between setting these fields and encoding.
		this._files(files);
		this._length(files);
		this._pieceLength(pieceCollector);
		this._pieces(pieceCollector);

		this._torrent.info = this._torrentInfo;

		return new Promise((resolve, reject) => {
			fs.writeFile(outPath, bencodec.encode(this._torrent), (err => {
				err ? reject(err) : resolve(true);
			}));
		});
	}

	/**
	 * Set 'announce' fields
	 */
	private _announce(): void {
		if (Array.isArray(this._parameters.announceList) && this._parameters.announceList[0]) {
			this._torrent.announce = this._parameters.announceList[0];
		}
	}

	/**
	 * Set 'announce-list' field
	 */
	private _announceList(): void {
		const announceList: Array<Array<string>> = [];

		if (Array.isArray(this._parameters.announceList)) {
			for (const announce of this._parameters.announceList) {
				announceList.push([ announce ]);
			}
		}

		this._torrent['announce-list'] = announceList;
	}

	/**
	 * Set 'comment' field
	 */
	private _comment(): void {
		if (this._parameters.comment) {
			this._torrent.comment = this._parameters.comment;
		}
	}

	/**
	 * Set 'created by' field
	 */
	private _createdBy(): void {
		this._torrent['created by'] = 'https://www.npmjs.com/package/dot-torrent';
	}

	/**
	 * Set 'creation date' field
	 */
	private _creationDate(): void {
		this._torrent['creation date'] = Math.ceil(Date.now() / 1000);
	}

	/**
	 * Set 'encoding' field
	 */
	private _encoding(): void {
		this._torrent.encoding = 'UTF-8';
	}


	/**
	 * Set 'files' field to torrent info
	 */
	private _files(files: Array<ISourceFileInfo>): void {
		if (isSingleFile(files)) {
			return ;
		}

		this._torrentInfo.files = files.map(file => {
			return { length: file.length, path: file.relativePath.split(path.sep) };
		});
	}

	/**
	 * Set 'length' field to torrent info
	 * only for single file torrent
	 */
	private _length(files: Array<ISourceFileInfo>): void {
		if (isSingleFile(files)) {
			this._torrentInfo.length = files[0].length;
		}
	}

	/**
	 * Set 'name' field to torrent info
	 */
	private _name(): void {
		this._torrentInfo.name = this._parameters.name
			? this._parameters.name
			: path.basename(path.resolve(this._parameters.source));
	}

	/**
	 * Set 'piece length' field to torrent info
	 */
	private _pieceLength(pieceCollector: PieceCollector): void {
		this._torrentInfo['piece length'] = pieceCollector.getPieceLength();
	}

	/**
	 * Set 'pieces' field to torrent info
	 */
	private _pieces(pieceCollector: PieceCollector): void {
		this._torrentInfo.pieces = pieceCollector.getPieces();
	}

	/**
	 * Set 'private' field to torrent info
	 */
	private _private(): void {
		this._torrentInfo.private = !!this._parameters.private ? 1 : 0;
	}

	/**
	 * Set 'publisher' field
	 */
	private _publisher(): void {
		if (this._parameters.publisher) {
			this._torrent.publisher = this._parameters.publisher;
		}
	}

	/**
	 * Set 'publisher-url' field
	 */
	private _publisherUrl(): void {
		// TODO: validate url
		if (this._parameters.publisherUrl) {
			this._torrent['publisher-url'] = this._parameters.publisherUrl;
		}
	}

}
