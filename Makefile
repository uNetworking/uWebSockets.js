default:
	$(CC) build.c
	./a.out || build.exe
# Linux only: runs the scenarios of benchmark/ on an instrumented build, and builds again with that profile.
# --sparse leaves out the functions that never ran, so they are compiled like without a profile
pgo:
	rm -rf profile
	$(CC) build.c -DPGO_GENERATE && ./a.out
	node benchmark/train.js
	llvm-profdata-18 merge --sparse -o profile/pgo.profdata profile/*.profraw
	rm dist/*.node
	$(CC) build.c -DPGO_USE && ./a.out
upload_host:
	git fetch origin binaries:binaries
	git checkout binaries
	cp dist/*.node .
	git add *.node
	git commit -m "Manually updated host binaries"
	git push origin binaries
	git checkout master
