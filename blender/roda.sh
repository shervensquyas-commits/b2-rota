cd /home/claude/filme
Q=$(python3 -c "print(','.join(map(str,list(range(2,16))+list(range(17,82,2))+[81])))")
MODO=ceu python3 camadas.py b2:car 0:82 432 936 8 > log_ceu.txt 2>&1
for f in carnaval chines flores pascoa patrick namorados festa junina pais brasil halloween diwali; do MODO=capa python3 camadas.py $f:car $Q 432 936 14 > log_$f.txt 2>&1; done; touch fim_filmes
