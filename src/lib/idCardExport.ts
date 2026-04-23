import html2canvas from "html2canvas";

export const CARD_EXPORT_SCALE = 4;

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
	return new Promise((resolve, reject) => {
		canvas.toBlob((blob) => {
			if (blob) resolve(blob);
			else reject(new Error("Unable to create PNG blob from canvas"));
		}, "image/png", 1.0);
	});
}

export async function renderCardToPngBlob(element: HTMLElement, scale = CARD_EXPORT_SCALE): Promise<Blob> {
	if (document.fonts?.ready) {
		await document.fonts.ready;
	}

	// Use html2canvas directly on the original element. It has its own built-in robust cloning engine.
	const canvas = await html2canvas(element, {
		backgroundColor: "#ffffff",
		scale: scale,
		useCORS: true,
		allowTaint: true,
		logging: true,
	});

	return await canvasToBlob(canvas);
}

export function downloadPngBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 100);
}
