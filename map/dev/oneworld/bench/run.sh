#!/bin/bash
# 全部情境各跑三輪；結果一行一筆寫進 bench/result.jsonl
cd "$(dirname "$0")/.."; : > bench/result.jsonl
one(){ timeout 90 node bench/load.mjs "$1" >> bench/result.jsonl 2>>bench/err.log || echo "{\"fail\":$1}" >> bench/result.jsonl; sleep 1; }
for r in 1 2 3; do
 for n in 24 100 200 300 500; do for d in scatter six; do one "{\"mode\":\"new\",\"n\":$n,\"dist\":\"$d\",\"sec\":10,\"r\":$r}"; done; done
 one "{\"mode\":\"new\",\"n\":500,\"dist\":\"plaza\",\"sec\":10,\"r\":$r}"
 one "{\"mode\":\"new\",\"n\":500,\"dist\":\"plaza\",\"always\":true,\"sec\":10,\"r\":$r}"
 one "{\"mode\":\"new\",\"n\":500,\"dist\":\"plaza\",\"gates\":10,\"sec\":10,\"r\":$r}"
 one "{\"mode\":\"new\",\"n\":500,\"dist\":\"plaza\",\"budget\":800,\"sec\":10,\"r\":$r}"
 one "{\"mode\":\"new\",\"n\":500,\"dist\":\"plaza\",\"tick\":50,\"sec\":10,\"r\":$r}"
 for n in 24 100 200 300 500; do for d in scatter six; do one "{\"mode\":\"old\",\"n\":$n,\"dist\":\"$d\",\"sec\":10,\"r\":$r}"; done; done
 one "{\"mode\":\"old\",\"n\":500,\"dist\":\"plaza\",\"sec\":10,\"r\":$r}"
done
echo done >> bench/result.jsonl
