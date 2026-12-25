// 背景。星空か、ホーム画面のスクリーンショット（iOS では本当に透けさせられないので、敷いて透けたように見せる）

const G: any = globalThis

export type Backdrop = { mode: "sky" | "home"; dim: number; blur: number; shade: boolean }

export const DIMS = [
  { value: 0.01, label: "なし" }, // 0 だとタップを受け取れないかもしれないので、見えないくらい薄くする
  { value: 0.15, label: "明るめ" },
  { value: 0.4, label: "ふつう" },
  { value: 0.6, label: "暗め" },
]
export const BLURS = [
  { value: 0, label: "なし" },
  { value: 3, label: "弱め" },
  { value: 10, label: "強め" },
]

const KEY = "side_launcher_backdrop"
const file = () => `${String(G.FileManager.documentsDirectory).replace(/\/+$/, "")}/side_launcher_home.jpg`

export function loadBackdrop(): Backdrop {
  return { mode: "sky", dim: 0.4, blur: 3, shade: true, ...(G.Storage.get(KEY) ?? {}) }
}

export function saveBackdrop(b: Backdrop) {
  G.Storage.set(KEY, b)
}

let image: any // undefined = まだ読んでいない / null = ない
export function homeImage(): any {
  if (image === undefined) {
    try {
      image = G.UIImage.fromFile(file()) ?? null
    } catch {
      image = null
    }
  }
  return image
}

// 選んだ写真から画像を取り出す。取り出し方は Scripting の版で違うので、あるものを使う
async function toImage(item: any): Promise<any> {
  if (typeof item?.toJPEGData === "function") return item
  for (const get of [
    () => item.uiImage?.(),
    () => item.itemProvider?.loadUIImage?.(),
    () => item.loadUIImage?.(),
    () => item.image?.(),
  ]) {
    try {
      const found = await get()
      if (typeof found?.toJPEGData === "function") return found
    } catch {}
  }
  throw new Error("選んだ写真を画像として読み込めませんでした")
}

async function choose(): Promise<any> {
  const P = G.Photos
  const picked = typeof P?.pick === "function" ? await P.pick({ mode: "images", limit: 1 }) : await P.pickPhotos(1)
  return Array.isArray(picked) ? picked[0] : picked
}

// 写真を選んで保存する。選ばずに閉じたら false
export async function pickHomeImage(): Promise<boolean> {
  const item = await choose()
  if (!item) return false
  const next = await toImage(item)
  if (next.width && next.height && next.height / next.width < 1.6) {
    throw new Error("縦長のスクリーンショットを選んでください")
  }
  const data = next.toJPEGData(0.9)
  if (!data) throw new Error("画像を保存できる形にできませんでした")
  await G.FileManager.writeAsData(file(), data)
  image = next
  return true
}

// バックアップ用。画像がなければ null
export async function homeImageBase64(): Promise<string | null> {
  if (!homeImage()) return null
  const data = await G.FileManager.readAsData(file())
  return data?.toBase64String() ?? null
}

export async function restoreHomeImage(base64: string) {
  const data = G.Data.fromBase64String(base64)
  const next = data && G.UIImage.fromBase64String(base64)
  if (!next) throw new Error("背景の画像を読み込めませんでした")
  await G.FileManager.writeAsData(file(), data)
  image = next
}
