#!/bin/zsh
# render.sh k n scene...
cd ${0:a:h}; k=$1; n=$2; shift 2
node -e 'const[k,n,...s]=process.argv.slice(1);console.log(JSON.stringify(s.map(x=>({url:`http://localhost:4599/trace.html?s=${x}&k=${k}&n=${n}`,out:`out/${x}.png`,png:1}))))' $k $n $@ > jobs-$$.json
node shoot.mjs jobs-$$.json 1; rm jobs-$$.json
