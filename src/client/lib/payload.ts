import type { Boot } from './app-context';

// サーバーがHTMLに埋め込む初期データ。
export type Payload = {
  boot: Boot;
  // 描画に使った問い合わせの結果。[鍵, 結果]
  data: [string, unknown][];
  // 失敗した問い合わせ。[鍵, 状態コード]
  errors: [string, number][];
  // 時間内に終わらず、HTMLの続きで届く問い合わせの鍵。
  pending: string[];
};

// 続きで届く1件。失敗したときは3つ目に状態コードが入る。
export type Late = [key: string, data: unknown, status?: number];

export const payloadId = 'payload';
export const lateQueue = '__late';
