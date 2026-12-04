const MAX_SIDE = 1600;
const SHRINK_ABOVE_BYTES = 1.5 * 1024 * 1024;

/**
 * Phone photos can be several megabytes. Shrink big ones before upload so the
 * vision model gets them quickly. Small photos are sent byte for byte, so the
 * same photo always hashes the same on the server.
 */
export async function preparePhoto(file: File): Promise<{ blob: Blob; name: string }> {
	if (file.size <= SHRINK_ABOVE_BYTES) return { blob: file, name: file.name };
	try {
		const bitmap = await createImageBitmap(file);
		const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
		const canvas = document.createElement("canvas");
		canvas.width = Math.round(bitmap.width * scale);
		canvas.height = Math.round(bitmap.height * scale);
		canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
		bitmap.close();
		const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
		if (!blob) return { blob: file, name: file.name };
		return { blob, name: file.name.replace(/\.[^.]+$/, "") + ".jpg" };
	} catch {
		return { blob: file, name: file.name };
	}
}
