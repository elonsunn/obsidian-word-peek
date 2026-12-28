/**
 * LZO1X decompressor, written from the stream format description in the Linux
 * kernel documentation (lzo.rst). Some older MDX/MDD files use this compression.
 *
 * The build swaps this in for the LZO module shipped with js-mdict, which is
 * under a different license than this project.
 */
export function decompress(input: Uint8Array, size: number): Uint8Array {
	const output = new Uint8Array(size);
	let read = 0;
	let written = 0;

	const corrupt = (): never => {
		throw new Error("Corrupt LZO data");
	};
	const byte = (): number => (read < input.length ? input[read++] : corrupt());

	/** Lengths that do not fit in the instruction continue in the following bytes. */
	const length = (value: number, max: number): number => {
		if (value !== 0) return value;
		let total = max;
		let next = byte();
		for (; next === 0; next = byte()) total += 255;
		return total + next;
	};
	const literals = (count: number) => {
		if (read + count > input.length || written + count > size) corrupt();
		output.set(input.subarray(read, read + count), written);
		read += count;
		written += count;
	};
	// Byte by byte, because a match may overlap what it is producing.
	const match = (distance: number, count: number) => {
		if (distance > written || written + count > size) corrupt();
		for (let i = 0; i < count; i++, written++) output[written] = output[written - distance];
	};

	/** Literals copied by the previous instruction: 0 to 3, or 4 for "four or more". */
	let state = 0;
	if (input[0] > 17) {
		const count = byte() - 17;
		literals(count);
		state = Math.min(count, 4);
	}

	for (;;) {
		const code = byte();
		let trailing: number;
		if (code >= 64) {
			const count = code >= 128 ? 5 + ((code >> 5) & 3) : 3 + ((code >> 5) & 1);
			trailing = code & 3;
			match((byte() << 3) + ((code >> 2) & 7) + 1, count);
		} else if (code >= 16) {
			const long = code >= 32;
			const count = 2 + (long ? length(code & 31, 31) : length(code & 7, 7));
			const word = byte() | (byte() << 8);
			trailing = word & 3;
			let distance = (word >> 2) + 1;
			if (!long) {
				distance = 16384 + ((code & 8) << 11) + (word >> 2);
				if (distance === 16384) break; // end of stream
			}
			match(distance, count);
		} else if (state === 0) {
			literals(3 + length(code, 15));
			state = 4;
			continue;
		} else {
			trailing = code & 3;
			const distance = (byte() << 2) + (code >> 2) + 1;
			if (state === 4) match(distance + 2048, 3);
			else match(distance, 2);
		}
		literals(trailing);
		state = trailing;
	}

	if (written !== size) corrupt();
	return output;
}

export default { decompress };
