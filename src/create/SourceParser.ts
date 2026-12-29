import fs from 'fs';
import path from 'path';
import { ISourceFileInfo } from '../types';

/**
 * Create error with a code, like errors from fs
 */
function createError(code: string, message: string): Error {
	return Object.assign(new Error(`${code}: ${message}`), { code });
}

/**
 * Reject pipes, sockets and devices: reading them may never end
 */
function assertFile(stats: fs.Stats, filePath: string): void {
	if (!stats.isFile()) {
		throw createError('EINVAL', `not a file or a directory '${filePath}'`);
	}
}

export default class SourceParser {

	private _files: Array<ISourceFileInfo>;
	private readonly _source: string;

	/**
	 * Constructor
	 */
	constructor(source: string) {
		this._files = [];
		this._source = source;

		this._parseSource();
	}

	/**
	 * Get files info
	 */
	public getFiles(): Array<ISourceFileInfo> {
		return this._files;
	}

	/**
	 * Get all file locations
	 */
	public getFilePathList(): Array<string> {
		const filePathList: Array<string> = [];

		for (const file of this._files) {
			filePathList.push( file.fullPath );
		}

		return filePathList;
	}

	/**
	 * Get total of files size
	 */
	public getTotalFilesSize(): number {
		let total = 0;

		for (const file of this._files) {
			total += file.length;
		}

		return total;
	}

	/**
	 * Get file info
	 */
	public getFileInfo(filePath: string, size?: number): { fullPath: string; relativePath: string; length: number; } {
		return {
			fullPath: path.resolve(filePath),
			relativePath: path.relative(this._source, filePath),
			length: size ?? fs.statSync(this._source).size,
		};
	}

	/**
	 * Parse source and collect files info
	 */
	private _parseSource(): void {
		const stats = fs.statSync(this._source);

		if (stats.isDirectory()) {
			this._collectDirectoryFilesRecursively(path.resolve(this._source));
		}
		else {
			assertFile(stats, this._source);
			this._files.push( this.getFileInfo(this._source) );
		}
	}

	/**
	 * Find all files in directory and collect info
	 */
	private _collectDirectoryFilesRecursively(directoryPath: string, parentPaths: Array<string> = []): void {
		const realPath = fs.realpathSync(directoryPath);

		if (parentPaths.includes(realPath)) {
			throw createError('ELOOP', `link to a parent directory '${directoryPath}'`);
		}

		const files = fs.readdirSync(directoryPath);

		for (const file of files) {
			const filePath = path.join(directoryPath, file);
			const fileStats = fs.statSync(filePath, { throwIfNoEntry: false });

			if (!fileStats) {
				throw createError('ENOENT', `broken link '${filePath}'`);
			}

			if (fileStats.isDirectory()) {
				this._collectDirectoryFilesRecursively(filePath, [ ...parentPaths, realPath ]);
			}
			else {
				assertFile(fileStats, filePath);
				this._files.push( this.getFileInfo(filePath, fileStats.size) );
			}
		}
	}

}
