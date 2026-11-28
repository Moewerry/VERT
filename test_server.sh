#!/bin/sh
set -eu

if [ "$#" -gt 1 ]; then
    printf '用法：%s [URL]\n' "$0" >&2
    exit 2
fi

url=${1:-http://127.0.0.1:80/}
if ! command -v curl >/dev/null 2>&1; then
    printf '需要先安装 curl。\n' >&2
    exit 1
fi

result_dir=$(mktemp -d "${TMPDIR:-/tmp}/vert-http-test.XXXXXX")
printf '访问地址：%s\n' "$url"

curl_exit=0
http_status=$(curl --silent --show-error --location --max-redirs 5 \
    --proto '=http,https' --proto-redir '=http,https' \
    --connect-timeout 5 --max-time 20 \
    --dump-header "$result_dir/headers.txt" \
    --output "$result_dir/body" \
    --write-out '%{http_code}' "$url") || curl_exit=$?

printf '\nHTTP 状态：%s\n' "$http_status"
printf '\n响应头（包含重定向过程）\n'
cat "$result_dir/headers.txt"

if [ -f "$result_dir/body" ]; then
    printf '\n响应内容预览（前 2000 字节）\n'
    head -c 2000 "$result_dir/body"
    printf '\n\n完整响应内容：%s/body\n' "$result_dir"
fi
printf '响应头文件：%s/headers.txt\n' "$result_dir"

if [ "$curl_exit" -ne 0 ]; then
    printf '\n请求未完成，curl 退出码：%s。请检查服务、端口映射和网络。\n' "$curl_exit" >&2
    exit "$curl_exit"
fi

case "$http_status" in
    2??) exit 0 ;;
    *) printf '\n服务已响应，但最终 HTTP 状态不是 2xx。\n' >&2; exit 1 ;;
esac
