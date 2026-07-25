#!/usr/bin/env python3
"""Generate a word cloud from tweet text stored in data/tweets.db."""

from __future__ import annotations

import argparse
import re
import sqlite3
from collections import Counter
from pathlib import Path

from janome.tokenizer import Tokenizer
from wordcloud import WordCloud

BASE = Path(__file__).resolve().parent
DEFAULT_DB = BASE / "data" / "tweets.db"
FONT_CANDIDATES = [
    Path(r"C:\Windows\Fonts\YuGothM.ttc"),
    Path(r"C:\Windows\Fonts\YuGothR.ttc"),
    Path(r"C:\Windows\Fonts\meiryo.ttc"),
    Path(r"C:\Windows\Fonts\msgothic.ttc"),
]

URL_RE = re.compile(r"https?://\S+", re.IGNORECASE)
MENTION_RE = re.compile(r"@\w+")
HASHTAG_RE = re.compile(r"#(\w+)", re.UNICODE)
RT_PREFIX_RE = re.compile(r"^RT\s+", re.IGNORECASE)
WHITESPACE_RE = re.compile(r"\s+")

KEEP_POS_PREFIXES = ("名詞",)
DROP_POS_EXACT = {
    "名詞,代名詞",
    "名詞,非自立",
    "名詞,数",
}
DROP_WORDS = {
    "こと",
    "もの",
    "よう",
    "さん",
    "ちゃん",
    "くん",
    "これ",
    "それ",
    "ため",
    "ところ",
    "感じ",
    "人",
    "自分",
    "今日",
    "明日",
    "昨日",
    "今年",
    "今",
    "時",
    "分",
    "rt",
    "qt",
    "http",
    "https",
    "t.co",
    "twitter",
    "tweet",
    "x.com",
    "いいね",
    "リツイート",
    "フォロー",
    "フォロワー",
    "the",
    "and",
    "for",
    "with",
    "from",
    "this",
    "that",
    "...",
    "…",
}
# Soft-dampen fragments that mainly appear inside strong compounds.
DAMPEN_FRAGMENTS = (
    "アカ",
    "ブル",
    "初音",
    "ミク",
    "エンド",
)
MIN_WORD_LEN = 2
# Promote compounds that appear often enough relative to corpus size.
COMPOUND_MIN_COUNT = 40


def find_font() -> Path:
    for path in FONT_CANDIDATES:
        if path.exists():
            return path
    raise FileNotFoundError("日本語フォントが見つかりません (Yu Gothic / Meiryo など)")


def clean_tweet_text(text: str) -> str:
    text = text or ""
    text = RT_PREFIX_RE.sub("", text)
    text = URL_RE.sub(" ", text)
    text = MENTION_RE.sub(" ", text)
    # Keep hashtag body as a normal word.
    text = HASHTAG_RE.sub(r"\1", text)
    text = WHITESPACE_RE.sub(" ", text)
    return text.strip()


def load_texts(db_path: Path) -> list[str]:
    conn = sqlite3.connect(str(db_path))
    try:
        rows = conn.execute(
            "SELECT text FROM tweets WHERE text IS NOT NULL AND trim(text) != ''"
        ).fetchall()
    finally:
        conn.close()
    return [clean_tweet_text(row[0]) for row in rows if clean_tweet_text(row[0])]


def _keep_word(word: str) -> bool:
    if len(word) < MIN_WORD_LEN:
        return False
    if word.lower() in DROP_WORDS or word in DROP_WORDS:
        return False
    if re.fullmatch(r"[\d０-９]+", word):
        return False
    if re.fullmatch(r"[a-zA-Z]", word):
        return False
    return True


def tokenize_texts(texts: list[str], tokenizer: Tokenizer) -> Counter:
    """Count words, joining consecutive nouns into compound phrases."""
    unigram: Counter[str] = Counter()
    bigram: Counter[str] = Counter()

    for text in texts:
        nouns: list[str] = []
        for token in tokenizer.tokenize(text):
            pos = token.part_of_speech
            if not any(pos.startswith(p) for p in KEEP_POS_PREFIXES):
                nouns.append("")
                continue
            if any(pos.startswith(p) for p in DROP_POS_EXACT):
                nouns.append("")
                continue
            if "接尾" in pos:
                nouns.append("")
                continue
            word = token.base_form if token.base_form != "*" else token.surface
            word = word.strip()
            if not _keep_word(word):
                nouns.append("")
                continue
            nouns.append(word)

        current: list[str] = []
        chunks: list[list[str]] = []
        for word in nouns:
            if word:
                current.append(word)
            elif current:
                chunks.append(current)
                current = []
        if current:
            chunks.append(current)

        for chunk in chunks:
            for word in chunk:
                unigram[word] += 1
            if len(chunk) >= 2:
                for i in range(len(chunk) - 1):
                    bigram[chunk[i] + chunk[i + 1]] += 1
            if len(chunk) >= 3:
                for i in range(len(chunk) - 2):
                    bigram[chunk[i] + chunk[i + 1] + chunk[i + 2]] += 1

    combined = Counter(unigram)
    for compound, count in bigram.items():
        if count < COMPOUND_MIN_COUNT:
            continue
        combined[compound] += count
    for fragment in DAMPEN_FRAGMENTS:
        if fragment in combined and combined[fragment] > 500:
            combined[fragment] = max(1, combined[fragment] // 4)
    return combined


def make_wordcloud(
    frequencies: Counter,
    *,
    font_path: Path,
    top_n: int,
    width: int,
    height: int,
    max_words: int,
) -> WordCloud:
    filtered = Counter(dict(frequencies.most_common(top_n)))
    return WordCloud(
        font_path=str(font_path),
        width=width,
        height=height,
        background_color="#0f1419",
        max_words=max_words,
        prefer_horizontal=0.85,
        colormap="YlOrRd",
        relative_scaling=0.45,
        min_font_size=10,
        collocations=False,
    ).generate_from_frequencies(filtered)


def main() -> None:
    parser = argparse.ArgumentParser(description="tweets.db の本文からワードクラウドを生成")
    parser.add_argument(
        "-i",
        "--input",
        default=str(DEFAULT_DB),
        help="入力 SQLite DB (default: data/tweets.db)",
    )
    parser.add_argument(
        "-o",
        "--output",
        default=str(BASE / "wordcloud-tweets.png"),
        help="出力 PNG (default: wordcloud-tweets.png)",
    )
    parser.add_argument(
        "--top-words",
        type=int,
        default=200,
        help="語の上位件数 (default: 200)",
    )
    parser.add_argument("--width", type=int, default=1600)
    parser.add_argument("--height", type=int, default=900)
    args = parser.parse_args()

    db_path = Path(args.input)
    print(f"読み込み: {db_path}")
    texts = load_texts(db_path)
    print(f"本文解析対象: {len(texts):,} 件")

    print("形態素解析中...")
    tokenizer = Tokenizer()
    freq = tokenize_texts(texts, tokenizer)

    font = find_font()
    print(f"フォント: {font.name}")
    print(f"語彙数: {len(freq):,}")

    out_path = Path(args.output)
    print("ワードクラウド生成中...")
    wc = make_wordcloud(
        freq,
        font_path=font,
        top_n=args.top_words,
        width=args.width,
        height=args.height,
        max_words=args.top_words,
    )
    wc.to_file(str(out_path))

    print("\n=== 上位20語 ===")
    for word, count in freq.most_common(20):
        print(f"  {count:6,}  {word}")

    print(f"\n出力: {out_path.resolve()}")


if __name__ == "__main__":
    main()
