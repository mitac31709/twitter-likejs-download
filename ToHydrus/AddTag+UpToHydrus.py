# ==========================================
# 重要: 必ず torch を最初にインポートする (DLL読み込みエラー対策)
# ==========================================
import gc
import torch  # 必ず一番上
import onnxruntime as ort
import json
import os
import glob
import re
import numpy as np
import hydrus_api
from hydrus_env import get_hydrus_config
from hydrus_api import TagAction
from PIL import Image
from transformers import Qwen2VLForConditionalGeneration, AutoProcessor
from qwen_vl_utils import process_vision_info

# ==========================================
# 設定エリア (Configuration)
# ==========================================
HYDRUS_API_KEY, HYDRUS_API_URL = get_hydrus_config()  # .env または環境変数から取得
BASE_DIR = "../downloads"                     # ツイートフォルダのルート
WD14_MODEL_PATH = "model.onnx"               # ダウンロードしたWD14モデルパス
WD14_TAGS_PATH = "selected_tags.csv"         # ダウンロードしたタグリスト

# VLMの設定 (RTX 4070 SUPERなら bfloat16 + FlashAttention 推奨)
VLM_MODEL_ID = "Qwen/Qwen2-VL-7B-Instruct-AWQ"
USE_VLM = False  # True: VLMを使用, False: WD14のみ使用

# ==========================================
# 1. WD14 Tagger Class (基盤層)
# ==========================================
class WD14Tagger:
    def __init__(self, model_path, tags_path):
        self.ort_session = ort.InferenceSession(model_path, providers=['DmlExecutionProvider'])
        import pandas as pd
        self.tags_df = pd.read_csv(tags_path)
        self.input_name = self.ort_session.get_inputs()[0].name
        self.size = 448 # EVA02-Large input size

    def predict(self, image_path, general_threshold=0.35, character_threshold=0.5):
        try:
            # 1. 画像読み込みと前処理
            img = Image.open(image_path).convert("RGB")
            # VRAM対策: 正方形にリサイズ
            img = img.resize((self.size, self.size), Image.BICUBIC)
            
            img_data = np.array(img, dtype=np.float32)
            
            # Normalize
            mean = np.array([0.48145466, 0.4578275, 0.40821073])
            std = np.array([0.26862954, 0.26130258, 0.27577711])
            
            img_data = (img_data / 255.0 - mean) / std
            img_data = img_data.astype(np.float32)
            img_data = np.expand_dims(img_data, axis=0) # NHWC

            # 2. 推論実行
            probs = self.ort_session.run(None, {self.input_name: img_data})[0][0]

            # 3. タグ抽出 (前の結果と混ざらないようコピー)
            df = self.tags_df.copy()
            df['probs'] = probs

            # -------------------------------------------------------
            # 【修正1】一般タグの抽出
            # -------------------------------------------------------
            # Category 0: General
            general_tags = df[
                (df['category'] == 0) & 
                (df['probs'] > general_threshold)
            ]['name'].apply(lambda x: x.replace('_', ' ')).tolist()

            # -------------------------------------------------------
            # 【修正2】キャラ・シリーズタグの厳格化と安全装置
            # -------------------------------------------------------
            character_tags = []

            # 安全装置: 'no humans' タグが含まれていたら、キャラタグは一切つけない
            if 'no humans' in general_tags:
                pass # そのまま空リストにしておく
            else:
                # Category 4: Character, Category 3: Series (Copyright)
                # 閾値0.5でキャラクター/シリーズタグを抽出
                char_series_df = df[
                    (df['category'].isin([3, 4])) & 
                    (df['probs'] > character_threshold)
                ]
                character_tags = char_series_df['name'].apply(lambda x: x.replace('_', ' ')).tolist()
            
            return general_tags, character_tags

        except Exception as e:
            print(f"WD14 Prediction Error: {e}")
            return [], []

# ==========================================
# 2. VLM Agent Class (推論層)
# ==========================================
class VLMAgent:
    def __init__(self, model_id):
        # （中略）モデル読み込み部分
        self.model = Qwen2VLForConditionalGeneration.from_pretrained(
            model_id,
            torch_dtype=torch.float16,
            device_map="auto",
            attn_implementation="sdpa",
        )

        # プロセッサの読み込み
        self.processor = AutoProcessor.from_pretrained(model_id)
        
        # ==========================================
        # 【追加】VRAM溢れ対策: 画像サイズの制限
        # ==========================================
        # デフォルトだと超高解像度まで読み込んでVRAMを食いつぶすため、
        # 1024x1024 (約100万画素) 程度に制限します。
        # これでVRAM使用量が安定し、速度も向上します。
        self.processor.image_processor.max_pixels = 1024 * 1024
        # ==========================================

    def analyze(self, image_path, tweet_text, wd14_tags):
        wd14_str = ", ".join(wd14_tags[:30]) # コンテキストが長くなりすぎないように上位30個
        
        prompt = f"""You are an expert image tagger for anime/manga/game character identification. Analyze the image and metadata carefully to identify characters and series with high accuracy.

## Context Information:
- Tweet Text: "{tweet_text}"
- Visual Tags (WD14): {wd14_str}

## Analysis Guidelines:

### Character Identification:
1. **Be Specific**: Use the full, official character name (e.g., "Hatsune Miku" not just "Miku", "Rem (Re:Zero)" not just "Rem")
2. **Multiple Characters**: If multiple distinct characters appear, list all of them
3. **Character vs Generic**: Only tag if you can identify a SPECIFIC named character. Do NOT tag generic descriptions like "girl", "boy", "anime character"
4. **Confidence**: Only include characters you are confident about (80%+ certainty). If uncertain, leave the array empty
5. **Name Format**: Use English names when available, preserve Japanese names if that's the primary form (e.g., "Sakura Kinomoto" or "木之本桜" → "Sakura Kinomoto")
6. **Aliases**: Include common aliases only if they're significantly different (e.g., "Tohru" and "Kobayashi-san" are different characters)

### Series Identification:
1. **Official Series Name**: Use the official English title when available (e.g., "Re:Zero -Starting Life in Another World-", "Fate/stay night")
2. **Franchise vs Series**: Tag the specific series/work, not just the franchise (e.g., "Fate/stay night" not just "Fate")
3. **Multiple Series**: If characters from different series appear, list all relevant series
4. **Confidence**: Only tag if you can identify the SPECIFIC series. Do NOT tag generic terms like "anime", "manga", "game"
5. **Format**: Use proper capitalization and punctuation as in official titles

### Copyright Identification:
1. **Company/Studio**: Tag the copyright holder (e.g., "Type-Moon", "Key", "Nintendo")
2. **Only if Clear**: Only include if clearly identifiable from the image or metadata

### Critical Rules:
- **Empty Arrays**: If you cannot identify ANY character or series with high confidence, return empty arrays []
- **No Guessing**: Do NOT make assumptions or guesses. Only tag what you can clearly identify
- **No Generic Terms**: Avoid generic terms like "anime character", "original character" unless explicitly stated
- **Tweet Text Priority**: If the tweet text explicitly mentions character/series names, prioritize those, but verify they match the image
- **Image Verification**: The character/series must actually appear in the image, not just be mentioned in text

## Output Format:
You MUST output ONLY valid JSON. No explanations, no markdown formatting, just pure JSON.

{{
    "character": ["full character name 1", "full character name 2"],
    "series": ["official series name"],
    "copyright": ["copyright holder name"]
}}

## Examples:

Example 1 (Clear identification):
{{
    "character": ["Rem", "Ram"],
    "series": ["Re:Zero -Starting Life in Another World-"],
    "copyright": ["Kadokawa"]
}}

Example 2 (No character - generic art):
{{
    "character": [],
    "series": [],
    "copyright": []
}}

Example 3 (Multiple characters):
{{
    "character": ["Saber", "Rin Tohsaka"],
    "series": ["Fate/stay night"],
    "copyright": ["Type-Moon"]
}}

Now analyze the provided image and output the JSON result:"""
        
        messages = [
            {
                "role": "user",
                "content": [
                    {"type": "image", "image": image_path},
                    {"type": "text", "text": prompt},
                ],
            }
        ]
        
        text = self.processor.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
        image_inputs, video_inputs = process_vision_info(messages)
        inputs = self.processor(
            text=[text], images=image_inputs, videos=video_inputs, padding=True, return_tensors="pt"
        ).to("cuda")

        generated_ids = self.model.generate(**inputs, max_new_tokens=512)
        output_text = self.processor.batch_decode(generated_ids, skip_special_tokens=True, clean_up_tokenization_spaces=False)[0]
        
        # 応答からJSON部分だけ抽出する堅牢なロジック
        try:
            # 最後の 'assistant' の応答を取得 (Qwenの出力形式による)
            if "assistant\n" in output_text:
                response = output_text.split("assistant\n")[-1]
            else:
                response = output_text
            
            # JSONっぽい部分を探す（複数のパターンを試す）
            json_match = re.search(r'\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}', response, re.DOTALL)
            if json_match:
                json_str = json_match.group()
                # バッククォートやマークダウンコードブロックを除去
                json_str = re.sub(r'```json\s*', '', json_str)
                json_str = re.sub(r'```\s*', '', json_str)
                json_str = json_str.strip()
                
                result = json.loads(json_str)
                # 必要なキーが存在することを確認
                if not isinstance(result, dict):
                    raise ValueError("Result is not a dictionary")
                
                # デフォルト値を設定
                return {
                    "character": result.get("character", []),
                    "series": result.get("series", []),
                    "copyright": result.get("copyright", [])
                }
            else:
                raise ValueError("No JSON found in response")
        except Exception as e:
            print(f"JSON Parse Error: {e}")
            print(f"Raw output: {output_text[:500]}...")  # 最初の500文字だけ表示
            return {"character": [], "series": [], "copyright": []}

# ==========================================
# 3. Main Pipeline
# ==========================================
def main():
    # Initialize
    client = hydrus_api.Client(HYDRUS_API_KEY, HYDRUS_API_URL)
    wd14 = WD14Tagger(WD14_MODEL_PATH, WD14_TAGS_PATH)
    vlm = None
    if USE_VLM:
        print("Initializing VLM...")
        vlm = VLMAgent(VLM_MODEL_ID)
    else:
        print("Running in WD14-only mode (VLM disabled)")
    
    # フォルダ探索: ./downloads/{tweetID}/{tweetID}.json
    json_files = glob.glob(os.path.join(BASE_DIR, "*", "*.json"))
    
    for json_file in json_files:
        print(f"Processing: {json_file}")
        
        # 3.1 Load Metadata (事実層)
        with open(json_file, 'r', encoding='utf-8') as f:
            data = json.load(f)
            
        tweet_id = data.get('id')
        description = data.get('description', '')
        author = data.get('author', {}).get('username', 'unknown')
        
        # 画像ファイルを探す (同じフォルダにある .jpg / .png を想定)
        folder_path = os.path.dirname(json_file)
        image_files = glob.glob(os.path.join(folder_path, "*.[jp][pn][g]")) # jpg or png
        
        if not image_files:
            continue
            
        for img_path in image_files:
            # 3.2 Run WD14 (視覚特徴)
            gen_tags, char_tags_wd14 = wd14.predict(img_path)
            
            # 3.3 Run VLM (文脈推論) - USE_VLMがTrueの場合のみ
            vlm_result = None
            if USE_VLM and vlm:
                vlm_result = vlm.analyze(img_path, description, gen_tags)
            else:
                vlm_result = {"character": [], "series": [], "copyright": []}
            
            # 3.4 Merge Tags
            final_tags = {}
            
            # 名前空間: general (WD14の出力を採用)
            final_tags["public tags"] = gen_tags
            
            # 名前空間: character
            if USE_VLM and vlm:
                # VLMモード: VLMの結果を優先
                vlm_chars = [c.lower().replace('_', ' ') for c in vlm_result.get('character', [])]
                if vlm_chars:  # 空でない場合のみ追加
                    final_tags["character"] = vlm_chars
            else:
                # WD14のみモード: WD14のキャラクタータグを使用
                if char_tags_wd14:  # 空でない場合のみ追加
                    final_tags["character"] = [c.lower().replace('_', ' ') for c in char_tags_wd14]
            
            # 名前空間: series
            if USE_VLM and vlm:
                # VLMモード: VLMの結果を使用
                vlm_series = [s.lower().replace('_', ' ') for s in vlm_result.get('series', [])]
                if vlm_series:  # 空でない場合のみ追加
                    final_tags["series"] = vlm_series
            # WD14のみモードではseriesタグは追加しない（WD14にはseriesカテゴリがないため）
            
            # 名前空間: copyright
            if USE_VLM and vlm:
                # VLMモード: VLMの結果を使用
                vlm_copyright = [c.lower().replace('_', ' ') for c in vlm_result.get('copyright', [])]
                if vlm_copyright:  # 空でない場合のみ追加
                    final_tags["copyright"] = vlm_copyright
            # WD14のみモードではcopyrightタグは追加しない（WD14にはcopyrightカテゴリがないため）
            
            # 名前空間: creator（空でない場合のみ追加）
            if author and author != 'unknown':
                final_tags["creator"] = [author]
            
            # 名前空間: meta (ツイート情報)
            if tweet_id:
                final_tags["meta"] = [f"tweet id:{tweet_id}"]

            # ==========================================
            # 3.5 Import to Hydrus (重複ファイル対応版)
            # ==========================================
            print(f"Importing {img_path}...")
            
            try:
                # 1. ファイルをアップロード
                with open(img_path, 'rb') as f:
                    ret = client.add_file(f)
                
                # 2. file_id の取得 (新規 or 既存 の分岐)
                file_metadata = None  # 後でタグ取得に使用
                if 'file_id' in ret:
                    # 新規登録できた場合
                    file_id = ret['file_id']
                    is_new_file = True
                    file_hash = None
                elif 'hash' in ret:
                    # すでに存在する場合 (file_idがないので、ハッシュから検索する)
                    print("  -> File already exists. Retrieving ID...")
                    file_hash = ret['hash']
                    # メタデータを取得してIDを取り出す（後でタグ取得にも使用）
                    metadata_response = client.get_file_metadata(hashes=[file_hash])
                    if 'metadata' in metadata_response and len(metadata_response['metadata']) > 0:
                        file_metadata = metadata_response['metadata'][0]
                        file_id = file_metadata['file_id']
                        is_new_file = False
                    else:
                        print(f"  -> Error: Could not retrieve ID for hash {file_hash}")
                        continue
                else:
                    print(f"  -> Upload failed with unknown response: {ret}")
                    continue

            except Exception as e:
                print(f"Upload failed: {e}")
                continue
            
            # 3. サービス(my tags等)のキーを取得
            try:
                services_response = client.get_services()
                # レスポンス構造の正規化（check.pyと同じ処理）
                services = services_response.get('services', services_response)

                target_service_key = None
                target_name = "my tags" 

                for key, svc in services.items():
                    # Type 0 (Tag Repo) or Type 5 (Local Tag Domain)
                    if svc['name'] == target_name and svc['type'] in [0, 5]:
                        target_service_key = key
                        break
                
                if target_service_key is None:
                    # 見つからない場合は強制指定 (前回のcheck.pyで判明したもの)
                    # target_service_key = '6c6f63616c2074616773' 
                    print(f"Error: Service '{target_name}' not found.")
                    continue

                # 4. 既存タグの取得（既存ファイルの場合）
                existing_tags_to_delete = []
                if not is_new_file and file_metadata:
                    print("  -> Retrieving existing tags...")
                    try:
                        # 既に取得済みのメタデータを使用（重複API呼び出しを回避）
                        if 'tags' in file_metadata:
                            # すべてのサービスのタグを確認
                            for svc_key, service_tags in file_metadata['tags'].items():
                                if svc_key == target_service_key:
                                    # storage_tagsを優先（実際のストレージ形式）
                                    # なければdisplay_tagsを使用
                                    if isinstance(service_tags, dict):
                                        if 'storage_tags' in service_tags and service_tags['storage_tags']:
                                            existing_tags_to_delete.extend(service_tags['storage_tags'])
                                        elif 'display_tags' in service_tags and service_tags['display_tags']:
                                            existing_tags_to_delete.extend(service_tags['display_tags'])
                                    elif isinstance(service_tags, list) and service_tags:
                                        existing_tags_to_delete.extend(service_tags)
                                    
                                    # 重複を除去（タグの形式を保持）
                                    existing_tags_to_delete = list(dict.fromkeys(existing_tags_to_delete))  # 順序を保持しつつ重複除去
                                    
                                    print(f"  -> Found {len(existing_tags_to_delete)} existing tags to delete")
                                    if len(existing_tags_to_delete) > 0:
                                        print(f"  -> Sample tags: {existing_tags_to_delete[:3]}")
                                    break
                    except Exception as e:
                        print(f"  -> Warning: Could not retrieve existing tags: {e}")
                        import traceback
                        traceback.print_exc()
                        existing_tags_to_delete = []

                # 5. タグの整形
                tags_to_add = []
                for namespace, tags in final_tags.items():
                    # 空のリストはスキップ
                    if not tags:
                        continue
                    if namespace == "public tags":
                        tags_to_add.extend(tags)
                    else:
                        tags_to_add.extend([f"{namespace}:{t}" for t in tags])
                
                # タグが空の場合はスキップ
                if not tags_to_add:
                    print("  -> No tags to add, skipping tag operations")
                    continue
                
                # 6. 既存タグの削除と新しいタグの追加
                if existing_tags_to_delete and len(existing_tags_to_delete) > 0:
                    print(f"  -> Deleting {len(existing_tags_to_delete)} existing tags...")
                    try:
                        # まず既存タグを削除
                        # タグリストが空でないことを確認
                        tags_to_delete = [tag for tag in existing_tags_to_delete if tag and tag.strip()]
                        if tags_to_delete:
                            client.add_tags(
                                file_ids=[file_id],
                                service_keys_to_actions_to_tags={
                                    target_service_key: {
                                        TagAction.DELETE: tags_to_delete
                                    }
                                }
                            )
                            print(f"  -> Deleted {len(tags_to_delete)} existing tags successfully")
                        else:
                            print(f"  -> No valid tags to delete")
                    except Exception as e:
                        print(f"  -> Warning: Failed to delete existing tags: {e}")
                        import traceback
                        traceback.print_exc()
                        # 削除に失敗しても続行
                
                # 新しいタグを追加（既存ファイルでも新規ファイルでも）
                try:
                    client.add_tags(
                        file_ids=[file_id], 
                        service_keys_to_tags={target_service_key: tags_to_add}
                    )
                    print(f"  -> Added {len(tags_to_add)} new tags")
                except Exception as e:
                    print(f"  -> Error: Failed to add tags: {e}")
                    raise

                # 7. URLの関連付け
                try:
                    tweet_url = f"https://twitter.com/{author}/status/{tweet_id}"
                    client.associate_url(file_ids=[file_id], urls_to_add=[tweet_url])
                    print(f"  -> Associated URL: {tweet_url}")
                except Exception as e:
                    print(f"  -> Warning: Failed to associate URL: {e}")
                    # URL関連付けの失敗は続行
                
                print(f"Done! Processed '{target_name}'. Tags: {tags_to_add[:3]}...")

            except Exception as e:
                print(f"Hydrus API Error: {e}")

            # ==========================================
            # 【追加】メモリお掃除タイム
            # ==========================================
            import gc
            gc.collect()            # Pythonのメモリゴミ捨て
            torch.cuda.empty_cache() # GPUのメモリゴミ捨て
            # ==========================================


if __name__ == "__main__":
    main()