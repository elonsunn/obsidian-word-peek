export const WORDS = [
	["apple", '<link rel="stylesheet" href="demo.css"><h3 class="hw">apple</h3><p>n. 苹果</p><img src="file://img/dot.png"><p><a href="entry://fruit">see fruit</a></p>'],
	["Polish", "<p>adj. 波兰的</p>"],
	["polish", "<p>v. 擦亮</p>"],
	["run", "<p>v. 跑</p>"],
	["ran", "@@@LINK=run"],
	["loop-a", "@@@LINK=loop-b"],
	["loop-b", "@@@LINK=loop-a"],
	["fruit", '<p>n. 水果</p><script>window.pwned = 1</script><img src="x://nothing" onerror="window.pwned = 2"><img src="https://example.invalid/track.png">'],
	["zebra", "<p>last entry</p>"],
];
