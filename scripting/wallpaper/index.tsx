// アプリ内で実行したときの画面
// 時間帯ごとの壁紙をプレビューし、写真アプリに保存できる
// （ショートカットから実行したときは intent.tsx が動く）

import {
  Button,
  HStack,
  Image,
  List,
  Navigation,
  NavigationStack,
  ProgressView,
  Script,
  Section,
  Text,
  useEffect,
  useState,
} from "scripting"
import { makeWallpaper } from "./make"

// プレビューできる時刻（null は「今」）
const CHOICES: { label: string; hour: number | null }[] = [
  { label: "今", hour: null },
  { label: "2時", hour: 2 },
  { label: "7時", hour: 7 },
  { label: "13時", hour: 13 },
  { label: "17時", hour: 17 },
  { label: "21時", hour: 21 },
]

const THEME_NAMES: Record<string, string> = {
  midnight: "深夜（銀青）",
  dawn: "朝（クリームと金茶）",
  day: "昼（チャコールと金）",
  dusk: "夕方（藍と銅）",
  night: "夜（黒と淡い金）",
}

function themeName(hour: number): string {
  if (hour < 5) return THEME_NAMES.midnight
  if (hour < 10) return THEME_NAMES.dawn
  if (hour < 16) return THEME_NAMES.day
  if (hour < 19) return THEME_NAMES.dusk
  return THEME_NAMES.night
}

function dateFor(hour: number | null): Date {
  const d = new Date()
  if (hour != null) d.setHours(hour, 0, 0, 0)
  return d
}

function MainView() {
  const [choice, setChoice] = useState<number | null>(null)
  const [image, setImage] = useState<UIImage | null>(null)
  const [info, setInfo] = useState("")
  const [message, setMessage] = useState<string | null>(null)

  async function load(hour: number | null) {
    setChoice(hour)
    setImage(null)
    setMessage(null)
    try {
      const wp = await makeWallpaper(dateFor(hour))
      setImage(wp.image)
      setInfo(`${themeName(wp.hour)} ・ seed ${wp.seed}`)
    } catch (e: any) {
      setMessage(`作れませんでした: ${e?.message ?? e}`)
    }
  }

  async function save() {
    if (!image) return
    try {
      await Photos.savePhoto(image as any)
      setMessage("写真アプリに保存しました")
    } catch (e: any) {
      setMessage(`保存できませんでした: ${e?.message ?? e}`)
    }
  }

  useEffect(() => {
    load(null)
  }, [])

  return (
    <NavigationStack>
      <List
        navigationTitle="壁紙"
        toolbar={{
          topBarLeading: <Button title="閉じる" action={() => Navigation.dismiss()} />,
        }}
      >
        <Section header={<Text>時刻を選んでプレビュー</Text>}>
          <HStack spacing={8}>
            {CHOICES.map((c) => (
              <Button
                title={c.label}
                buttonStyle={choice === c.hour ? "borderedProminent" : "bordered"}
                action={() => load(c.hour)}
              />
            ))}
          </HStack>
        </Section>

        <Section footer={<Text>{info}</Text>}>
          {image ? (
            <Image image={image} resizable scaleToFit frame={{ height: 420 }} />
          ) : (
            <ProgressView />
          )}
        </Section>

        <Section footer={message ? <Text>{message}</Text> : undefined}>
          <Button title="この壁紙を写真に保存" systemImage="square.and.arrow.down" action={save} />
        </Section>
      </List>
    </NavigationStack>
  )
}

async function run() {
  await Navigation.present({ element: <MainView /> })
  Script.exit()
}

run()
