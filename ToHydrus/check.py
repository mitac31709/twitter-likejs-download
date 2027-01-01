import hydrus_api
from hydrus_env import get_hydrus_config

# AddTag+UpToHydrus.py と同じ設定にしてください
# .env または環境変数から取得（HYDRUS_API_KEY / HYDRUS_API_URL）
HYDRUS_API_KEY, HYDRUS_API_URL = get_hydrus_config()

client = hydrus_api.Client(HYDRUS_API_KEY, HYDRUS_API_URL)

try:
    print(f"Connecting to {HYDRUS_API_URL}...")
    response = client.get_services()
    
    # レスポンス構造の正規化
    services = response.get('services', response)

    print("\n=== Service List ===")
    print(f"{'Service Name':<20} | {'Type':<5} | {'Service Key (ID)'}")
    print("-" * 80)

    found_tag_service = False
    for key, svc in services.items():
        # Type 0 が「タグサービス」です
        if svc['type'] == 0:
            print(f"{svc['name']:<20} | {svc['type']:<5} | {key}")
            found_tag_service = True
        else:
            # 参考までに他のサービスも表示（ファイルリポジトリなど）
            print(f"{svc['name']:<20} | {svc['type']:<5} | {key} (Not a tag service)")
    
    print("-" * 80)
    if not found_tag_service:
        print("Warning: No Tag Service (Type 0) found!")

except Exception as e:
    print(f"Error: {e}")