/// <reference types="node" preserve="true" />
import crypto from 'crypto';
import * as fs from 'fs';

const READ_LENGTH = 262144;

export default class PieceCollector {

	private _files: Array<string>;
	private _pieces: Array<Buffer>;
	private _totalLength: number;

	/**
	 * Constructor
	 */
	constructor(files: Array<string>, totalLength: number) {
		this._files = files;
		this._pieces = [];
		this._totalLength = totalLength;
	}

	/**
	 * Calculate piece length
	 */
	public getPieceLength(): number {
		return Math.max(16384, 1 << Math.log2(this._totalLength < 1024
			? 1
			: this._totalLength / 1024) + 0.5 | 0);
	}

	/**
	 * Read files and collect pieces
	 */
	public async collectFromFiles(): Promise<void> {
		const pieceLength = this.getPieceLength();
		const pieces: Array<Buffer> = [];
		const buffer = Buffer.alloc(READ_LENGTH);
		let hash = crypto.createHash('sha1');
		let bytesLeft = pieceLength;

		for (const file of this._files) {
			const handle = await fs.promises.open(file);

			try {
				let bytesRead: number;

				do {
					({ bytesRead } = await handle.read(buffer, 0, Math.min(READ_LENGTH, bytesLeft), null));
					hash.update(buffer.subarray(0, bytesRead));
					bytesLeft -= bytesRead;

					if (!bytesLeft) {
						pieces.push(hash.digest());
						hash = crypto.createHash('sha1');
						bytesLeft = pieceLength;
					}
				} while (bytesRead);
			}
			finally {
				await handle.close();
			}
		}

		if (bytesLeft < pieceLength) {
			pieces.push(hash.digest());
		}

		this._pieces = pieces;
	}

	/**
	 * Get collected pieces
	 */
	public getPieces(): Buffer {
		return Buffer.concat(this._pieces);
	}

}
