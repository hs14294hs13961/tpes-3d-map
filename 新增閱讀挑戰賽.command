#!/bin/bash
# 雙擊就能新增一個月的閱讀挑戰賽
cd "$(dirname "$0")" || exit 1
python3 tools/reading/add_challenge.py
echo
read -r -p "按 Enter 關閉視窗"
