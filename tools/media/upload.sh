#!/usr/bin/env bash
# Загрузка медиафайлов в Garage (S3), TASK-75. Описание: tools/media/README.md
set -euo pipefail

usage() { echo "Использование: $0 <dev|uat|prod> <файл или каталог> [путь в бакете]" >&2; exit 2; }
fail() { echo "Ошибка: $*" >&2; exit 1; }

[ $# -ge 2 ] && [ $# -le 3 ] || usage
ENVIRONMENT=$1 SOURCE=$2 TARGET=${3:-}
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$HERE/../.." && pwd)

case $ENVIRONMENT in dev|uat|prod) ;; *) usage ;; esac
[ -e "$SOURCE" ] || fail "нет файла или каталога: $SOURCE"
case /$TARGET/ in */../*) fail "путь в бакете не должен содержать «..»" ;; esac
for tool in aws sha256sum; do command -v "$tool" >/dev/null || fail "нужна программа $tool"; done

# shellcheck disable=SC1090
source "${MEDIA_CONF_DIR:-$HERE/env}/$ENVIRONMENT.conf"

# Ключ: из env, иначе из файла вне репозитория.
if [ -z "${AWS_ACCESS_KEY_ID:-}" ] || [ -z "${AWS_SECRET_ACCESS_KEY:-}" ]; then
    case $MEDIA_KEY_FILE in /*) ;; *) MEDIA_KEY_FILE=$ROOT/$MEDIA_KEY_FILE ;; esac
    [ -f "$MEDIA_KEY_FILE" ] || fail "нет ключа: задайте AWS_ACCESS_KEY_ID и AWS_SECRET_ACCESS_KEY или создайте $MEDIA_KEY_FILE"
    # shellcheck disable=SC1090
    source "$MEDIA_KEY_FILE"
fi
[ -n "${AWS_ACCESS_KEY_ID:-}" ] && [ -n "${AWS_SECRET_ACCESS_KEY:-}" ] || fail "ключ неполный: $MEDIA_KEY_FILE"
export AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_DEFAULT_REGION=$MEDIA_S3_REGION AWS_PAGER=""
unset AWS_SESSION_TOKEN AWS_PROFILE

s3api() { aws --endpoint-url "$MEDIA_S3_ENDPOINT" s3api "$@"; }

content_type() {
    case ${1,,} in
        *.mp4) echo video/mp4 ;;
        *.webm) echo video/webm ;;
        *.mov) echo video/quicktime ;;
        *.png) echo image/png ;;
        *.jpg|*.jpeg) echo image/jpeg ;;
        *.webp) echo image/webp ;;
        *.avif) echo image/avif ;;
        *.gif) echo image/gif ;;
        *.svg) echo image/svg+xml ;;
        *.mp3) echo audio/mpeg ;;
        *.ogg) echo audio/ogg ;;
        *.wav) echo audio/wav ;;
        *.pdf) echo application/pdf ;;
        *.txt|*.srt) echo "text/plain; charset=utf-8" ;;
        *.vtt) echo "text/vtt; charset=utf-8" ;;
        *) file -b --mime-type "$1" 2>/dev/null || echo application/octet-stream ;;
    esac
}

# Ссылка: всё, кроме безопасных символов и «/», — в процентной записи.
url_path() {
    local LC_ALL=C value=$1 result="" char i
    for ((i = 0; i < ${#value}; i++)); do
        char=${value:i:1}
        case $char in
            [a-zA-Z0-9._~/-]) result+=$char ;;
            *) result+=$(printf '%%%02X' "$(( $(printf '%d' "'$char") & 255 ))") ;;
        esac
    done
    echo "$result"
}

upload() {
    local path=$1 key=$2 size hash remote error url
    url=$MEDIA_PUBLIC_URL/$(url_path "$key")
    size=$(stat -c %s "$path")

    if [ "$size" -ge $((MEDIA_MAX_MB * 1000000)) ]; then
        echo "Пропущен: $path — больше $MEDIA_MAX_MB МБ" >&2
        return 1
    fi

    hash=$(sha256sum "$path" | cut -d' ' -f1)

    if remote=$(s3api head-object --bucket "$MEDIA_BUCKET" --key "$key" --query Metadata.sha256 --output text 2>&1); then
        if [ "$remote" = "$hash" ]; then
            echo "Без изменений: $url"
            return 0
        fi
    else
        error=$remote
        case $error in *404*|*"Not Found"*|*NoSuchKey*) ;; *) echo "$error" >&2; return 1 ;; esac
    fi

    s3api put-object --bucket "$MEDIA_BUCKET" --key "$key" --body "$path" \
        --content-type "$(content_type "$path")" --metadata "sha256=$hash" >/dev/null || return 1
    echo "Загружен: $url"
}

TARGET=${TARGET#/}
failed=0

if [ -d "$SOURCE" ]; then
    base=${TARGET%/}
    while IFS= read -r -d '' path; do
        relative=${path#"${SOURCE%/}"/}
        upload "$path" "$MEDIA_PREFIX${base:+$base/}$relative" || failed=$((failed + 1))
    done < <(find "${SOURCE%/}" -type f -not -path '*/.*' -print0 | sort -z)
else
    # Без пути — имя файла; путь на «/» — каталог в бакете.
    case $TARGET in ""|*/) TARGET=$TARGET$(basename "$SOURCE") ;; esac
    upload "$SOURCE" "$MEDIA_PREFIX$TARGET" || failed=1
fi

[ "$failed" -eq 0 ] || fail "не загружено файлов: $failed"
