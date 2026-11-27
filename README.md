# Starterpack-JS: An exercise in futility

> [!CAUTION]
> You may actually be looking for [starterpack](https://github.com/joshleaves/starterpack). This repository is about a "prologue" attempt at coding it.

One of my favorite piece of writings about LLMs is [Your LLM Doesn't Write Correct Code. It Writes Plausible Code.](https://blog.katanaquant.com/p/your-llm-doesnt-write-correct-code), and this project is another argument in its favor.

While it was designed with care and love, and handled to a smart LLM (I believe it was [the chinese one](https://www.reddit.com/r/programminghumor/comments/1xfohrb/the_chinese/)) in the form of multiple tickets and proper steps, it ended up being like a child I never wanted. Maybe it was working as intended, but alas, it was ugly:

- The [CLI](/src/cli.ts) code definition was ugly.   
- The responsibilities were split in ways the CIA couldn't waterboard out of me.
- I was expecting classes and objects to separate states, but it just felt like functions were tossed all around.   

I tried looking at the files, but nothing in there made me feel _love_. Nowhere could I find pleasure. And the only thing I wanted was to make elegant code, I wanted something that worked, and no matter how _meme-y_ that sounded, I wanted to rewrite it in Rust.

Which [I did](https://github.com/joshleaves/starterpack).

I'm still unsure whether LLMs are at fault: another LLM wrote the code precisely as I instructed it, and I got the properly-defined boundaries I wanted.

This code is left here as a comparison for curious viewers.
