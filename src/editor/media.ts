export async function readImage(file: File, cover = false) {
  if (!['image/png', 'image/webp', 'image/jpeg'].includes(file.type) || file.size > 10 * 1024 * 1024)
    throw Error('请选择 10 MB 以内的 PNG、WebP 或 JPEG 图片。')
  const image = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) throw Error('浏览器无法处理图片。')
    for (const limit of (cover ? [1550, 1200, 960, 720, 480] : [960, 768, 576, 420])) {
      const ratio = Math.min(1, limit / Math.max(image.width, image.height))
      canvas.width = Math.max(1, Math.round(image.width * ratio))
      canvas.height = Math.max(1, Math.round(image.height * ratio))
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      const data = canvas.toDataURL('image/webp', .84)
      if (data.startsWith('data:image/') && data.length <= (cover ? 340000 : 160000)) return data
    }
    throw Error('图片过大，请先缩小图片再上传。')
  } finally { image.close() }
}
