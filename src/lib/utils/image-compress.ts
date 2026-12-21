export async function compressImageForUpload(
  file: File,
  options: { maxDimension?: number; quality?: number; preserveSmaller?: boolean } = {}
): Promise<File> {
  const { maxDimension = 1600, quality = 0.82, preserveSmaller = true } = options;

  if (typeof window === "undefined" || !file.type.startsWith("image/")) {
    return file;
  }

  if (file.type === "image/gif" || file.type === "image/svg+xml") {
    return file;
  }

  try {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const element = new window.Image();
        element.onload = () => resolve(element);
        element.onerror = reject;
        element.src = objectUrl;
      });

      const scale = Math.min(
        1,
        maxDimension / Math.max(img.naturalWidth || 1, img.naturalHeight || 1)
      );
      const targetWidth = Math.max(1, Math.round(img.naturalWidth * scale));
      const targetHeight = Math.max(1, Math.round(img.naturalHeight * scale));

      const canvas = document.createElement("canvas");
      canvas.width = targetWidth;
      canvas.height = targetHeight;

      const ctx = canvas.getContext("2d");
      if (!ctx) return file;

      ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

      const outputType = file.type === "image/png" ? "image/webp" : "image/jpeg";
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, outputType, quality)
      );

      if (!blob || (preserveSmaller && blob.size >= file.size)) {
        return file;
      }

      const ext = outputType === "image/webp" ? "webp" : "jpg";
      const baseName = file.name.replace(/\.[^.]+$/, "") || "image";
      return new File([blob], `${baseName}.${ext}`, { type: outputType });
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return file;
  }
}

export async function createImageBlurDataURL(file: File): Promise<string | null> {
  if (typeof window === "undefined" || !file.type.startsWith("image/")) return null;
  if (file.type === "image/svg+xml" || file.type === "image/gif") return null;
  try {
    const objectUrl = URL.createObjectURL(file);
    try {
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const element = new window.Image();
        element.onload = () => resolve(element);
        element.onerror = reject;
        element.src = objectUrl;
      });
      const canvas = document.createElement("canvas");
      canvas.width = 16;
      canvas.height = 16;
      const context = canvas.getContext("2d");
      if (!context) return null;
      context.drawImage(image, 0, 0, 16, 16);
      return canvas.toDataURL("image/webp", 0.35);
    } finally { URL.revokeObjectURL(objectUrl); }
  } catch { return null; }
}


export async function getImageDimensions(file: File): Promise<{ width: number; height: number } | null> {
  if (typeof window === "undefined" || !file.type.startsWith("image/")) return null;
  try {
    const objectUrl = URL.createObjectURL(file);
    try {
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const element = new window.Image();
        element.onload = () => resolve(element);
        element.onerror = reject;
        element.src = objectUrl;
      });
      if (!image.naturalWidth || !image.naturalHeight) return null;
      return { width: image.naturalWidth, height: image.naturalHeight };
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return null;
  }
}
