# VidNavigator skills: video for AI agents

**Paste a video link and ask.** Your agent reads what is said and what is shown in the video, and answers with timestamps. YouTube, TikTok, Instagram, X, Facebook, Vimeo, Dailymotion, Loom, Rumble and Snapchat, videos of any length.

```text
/watch https://www.youtube.com/watch?v=jNQXAC9IVRw what does he say about the elephants?
/search tiktok creatine gummies, most liked this week in the UK
/search youtube Neil deGrasse Tyson explains gravity
/search youtube the latest videos of @FRANCE24
/search snapchat what is trending in the UK
/tiktok-live skincare
/youtube-live election results
/youtube-live @newschannel what is on screen right now?
```

Or just say it: *"transcribe this Instagram reel and give me the three key points"*, *"take these 80 TikToks and give me a CSV with the product, the price and the claims"*.

**Nothing to install on your machine:** no video tool, no speech-to-text model. The videos are read by the [VidNavigator](https://vidnavigator.com) API, so the same skills work in Claude Code, Codex, Cursor, Gemini CLI, GitHub Copilot and every agent that supports [Agent Skills](https://agentskills.io).

## The skills

| Skill | Use it like this | What the agent does |
|---|---|---|
| [`watch`](skills/watch/SKILL.md) | `/watch <link> [question]` | Reads what the video says and what it shows, scene by scene, with the text on screen, and answers with timestamps |
| [`search`](skills/search/SKILL.md) | `/search tiktok <keywords>` | The latest or most liked TikToks for a keyword, by country and period, or the videos of one account, with views, likes, comments and shares. No TikTok login needed |
| | `/search youtube <request>` | YouTube's own results for a query (recent uploads, Shorts, long videos, by country) or the videos of a channel, in a fast list; or the videos that match by what they say, with a link to the passage: a quote, an explanation, or videos for and against a claim or a post on X |
| | `/search snapchat <request>` | What is on Snapchat about a topic or a hashtag, a country's trending Spotlight videos, the latest public snaps of a place, a creator's profile, in a table |
| [`tiktok-live`](skills/tiktok-live/SKILL.md) | `/tiktok-live <keywords>` or `/tiktok-live @creator` | The LIVE rooms broadcasting right now for a keyword, one room with its viewers and latest comments, what is said in it, as it is said, and what it shows, scene by scene |
| [`youtube-live`](skills/youtube-live/SKILL.md) | `/youtube-live <keywords>`, `/youtube-live @channel` or `/youtube-live <link>` | The YouTube broadcasts live right now for a keyword, with their viewers, one live with its viewers, likes and latest chat messages, what is said in it, as it is said, and what it shows, scene by scene |
| [`video-dataset`](skills/video-dataset/SKILL.md) | "Give me a CSV of these videos with the brand, the price and the claims" | Finds the videos, extracts the same fields from each one, writes one row per video |
| [`vidnavigator-api`](skills/vidnavigator-api/SKILL.md) | "Add video transcripts to my app" | Writes code against the VidNavigator API with the Python and JavaScript SDKs |

You do not have to type a command: your agent picks a skill on its own when your request calls for it.

## Install

**1. Get an API key** in [VidNavigator Studio → API](https://vidnavigator.com/studio/api). The trial is free and needs no credit card.

**2. Install the skills** for your agent.

### Claude Code

```text
/plugin marketplace add vidnavigator/skills
/plugin install vidnavigator@vidnavigator
```

Claude Code asks for your API key and keeps it in your system's secure storage. The plugin brings the skills and the VidNavigator MCP server, so Claude calls the tools natively. Type `/watch` and pick the suggestion (`/vidnavigator:watch`). To watch what a live shows, see also [what it needs](#how-it-works).

From a terminal, in one command:

```bash
claude plugin install vidnavigator --marketplace vidnavigator/skills --config api_key=YOUR_API_KEY
```

### Codex, Cursor, Gemini CLI, Copilot, OpenCode, Windsurf and other agents

```bash
npx skills add vidnavigator/skills -g
```

The [skills CLI](https://github.com/vercel-labs/skills) asks which agents to install into (or pass `-a codex`, `-a cursor`, `-a gemini-cli`, `-a github-copilot`...). It needs Node.js 22.20 or later; the skills themselves run on Node.js 18. Then give the skills your API key, in one of two ways:

```bash
export VIDNAVIGATOR_API_KEY="your_key"                 # macOS, Linux
setx VIDNAVIGATOR_API_KEY "your_key"                   # Windows, then reopen the terminal
```

or save the key, alone on one line, in the file `~/.config/vidnavigator/api_key`. The file is the safer choice for desktop apps, which do not always see your shell's variables.

Restart your agent, then `/watch <link>`.

<details>
<summary>Codex: install as a plugin instead</summary>

```bash
codex plugin marketplace add vidnavigator/skills
```

Then install **VidNavigator** from `/plugins`, and set `VIDNAVIGATOR_API_KEY` as above.

</details>

<details>
<summary>Already have a skill named <code>watch</code> or <code>search</code>?</summary>

Skills installed with `npx skills add` are stored by name, so a second skill with the same name replaces the first. Install only the one you want with `--skill`, for example `npx skills add vidnavigator/skills -g --skill tiktok-live` or `npx skills add vidnavigator/skills -g --skill youtube-live`. In Claude Code the plugin keeps its own names (`/vidnavigator:watch`), so nothing is replaced.

</details>

### OpenClaw

The VidNavigator plugin on [ClawHub](https://clawhub.ai/vidnavigator) brings the six skills and the MCP server in one install. Sign in with your VidNavigator account while the Gateway runs:

```bash
openclaw plugins install clawhub:@vidnavigator/vidnavigator
openclaw mcp login vidnavigator
```

`login` prints a link: sign in and click **Allow**. The skills can also run with an API key in `VIDNAVIGATOR_API_KEY` (or `~/.config/vidnavigator/api_key`), as above.

To add one skill only, install it on its own, for example `openclaw skills install @vidnavigator/vidnavigator-youtube-live` (`vidnavigator-watch`, `vidnavigator-search`, `vidnavigator-tiktok-live`, `vidnavigator-video-dataset`, `vidnavigator-api`).

### Hermes Agent

The Skills Hub finds the skills through skills.sh and ClawHub:

```bash
hermes skills search vidnavigator
hermes skills install skills-sh/vidnavigator/skills/watch
hermes skills install skills-sh/vidnavigator/skills/youtube-live
```

Install the others the same way (`search`, `tiktok-live`, `video-dataset`). Then give them your API key as above.

### Claude on the web, desktop and mobile

No API key to copy: Claude signs you in to your VidNavigator account.

1. In Claude, open **Customize → Connectors**, select **Add**, then **Add custom connector**.
2. Enter a name and the address `https://api.vidnavigator.com/mcp/`. Keep the sign-in choice that Claude detects, add no request header, and click **Add**.
3. Click **Connect**, sign in to VidNavigator and click **Allow**.

Claude then has every tool of the VidNavigator MCP server, in the browser, in Claude Desktop and in the mobile apps. It gets read access on the credits of your plan, and the connection can be ended at any time in [Studio → API](https://vidnavigator.com/studio/api).

<details>
<summary>Claude Desktop with an API key instead</summary>

Open **Settings → Developer → Edit Config**, add the server to `claude_desktop_config.json`, and restart Claude Desktop. It needs Node.js 18 or later:

```json
{
  "mcpServers": {
    "vidnavigator": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://api.vidnavigator.com/mcp/", "--header", "X-API-Key:YOUR_API_KEY"]
    }
  }
}
```

Keep `X-API-Key:` and the key together, with no space.

</details>

### ChatGPT

No API key to copy: ChatGPT signs you in to your VidNavigator account.

1. Open the [VidNavigator plugin](https://chatgpt.com/plugins/plugin_asdk_app_6b05bec11744819188dd198f82bdf236) in ChatGPT and install it.
2. Sign in to VidNavigator and click **Allow**.
3. In a new conversation, ask: "Summarize this video: https://www.youtube.com/watch?v=..."

<details>
<summary>The plugin is not available on your account?</summary>

Add the server by its address. On [chatgpt.com/plugins](https://chatgpt.com/plugins), select **+**, then **Add custom MCP server**. Name it VidNavigator, enter the server URL `https://api.vidnavigator.com/mcp/`, and choose **OAuth**. Accept the warning, select **Create as a plugin**, then install it.

</details>

### Any other MCP client

The MCP server is hosted at `https://api.vidnavigator.com/mcp/` and takes the key in an `X-API-Key` header (or `Authorization: Bearer`). A client that supports OAuth can leave the key out: the server then asks it to sign the user in. The exact file depends on the client; for most of them:

```json
{
  "mcpServers": {
    "vidnavigator": {
      "type": "http",
      "url": "https://api.vidnavigator.com/mcp/",
      "headers": { "X-API-Key": "YOUR_API_KEY" }
    }
  }
}
```

Setup for each client, and the list of tools: [docs.vidnavigator.com/mcp-server](https://docs.vidnavigator.com/mcp-server).

## How it works

Each skill names the VidNavigator tools to call, and runs them in whichever way your agent offers:

- **MCP tools**, when the VidNavigator MCP server is connected (the Claude Code plugin sets it up).
- **A bundled command-line script** for a tool the agent does not have: `scripts/vn.mjs`, one file with no dependency, shipped inside each skill. It needs Node.js 18 or later and calls the same tools over HTTPS.

**To watch what a live shows**, `/tiktok-live` and `/youtube-live` use the script when the MCP server does not list `start_tiktok_live_watch` and `start_youtube_live_watch`. Your agent must then be able to run a command, with Node.js 18 or later, and the script must find your API key, in `VIDNAVIGATOR_API_KEY` or in the file `~/.config/vidnavigator/api_key`: it does not see the key you gave to the Claude Code plugin, nor an account you signed in to.

This is what a skill gets back for the first video ever posted on YouTube:

```console
$ node skills/watch/scripts/vn.mjs get_video_transcript \
    video_url="https://www.youtube.com/watch?v=jNQXAC9IVRw" --transcript zoo.txt
Transcript written to zoo.txt (about 55 words).

$ cat zoo.txt
Title: Me at the zoo
Channel: jawed
URL: https://www.youtube.com/watch?v=jNQXAC9IVRw
Duration: 0:19
Published: 2005-04-24

[0:01] All right, so here we are, in front of the elephants the cool thing about these guys is that
they have really... really really long trunks and that's cool (baaaaaaaaaaahhh!!) and that's pretty
much all there is to say
```

The only server contacted is `api.vidnavigator.com`. Your key is read from `VIDNAVIGATOR_API_KEY` or from `~/.config/vidnavigator/api_key`, and is sent nowhere else. Check your setup at any time:

```bash
node skills/watch/scripts/vn.mjs setup
```

## What it reads, and what it does not

- It reads what is **said** in a video (the platform's captions, or speech-to-text when there are none) and the video's details: title, creator, date, views, likes.
- `/watch` also reads what is **shown**: the scenes, each with a description of the picture and the text on screen. The picture is followed scene by scene, so something visible for an instant can be missed. `video-dataset` reads it too when a column is on screen and not said (`include_scenes`), and `/tiktok-live` and `/youtube-live` read the picture of a live. `/search` works from what is said.
- `/watch` is for recorded videos: it cannot read the picture of a live stream, or of a clip of a few seconds, and then answers from the speech.
- A broadcast that is live now is heard and seen as it happens: `/youtube-live` and `/tiktok-live` transcribe what is said, as it is said, and describe what is shown, scene by scene. They are two sessions, one for the words and one for the picture ([what watching a live needs](#how-it-works)). A YouTube live restricted to members or by age cannot be read.
- A private, deleted, age-restricted or region-locked video returns an error, which the agent reports as it is.
- A video without captions is transcribed from its audio, on YouTube as on every other platform.
- When it matters who says what, in an interview or a debate, a transcription can label each voice (`A`, `B`...), and `/watch` can do it next to the scenes. A label tells the voices apart, it does not name a person.

## Credits

Every call draws from your VidNavigator [credits](https://vidnavigator.com/pricing), like the same call through the API. The skills are written to spend little: they bound every search, do not fetch a transcript twice, and tell you the size of a large run before starting it. Ask your agent "how many VidNavigator credits do I have left?" at any time.

## For developers

VidNavigator is also a REST API with [Python](https://github.com/vidnavigator/vidnavigator-python) and [JavaScript](https://github.com/vidnavigator/vidnavigator-js) SDKs: [docs.vidnavigator.com](https://docs.vidnavigator.com). The `vidnavigator-api` skill teaches your coding agent to use them.

Working on this repository (`chatgpt/` holds the package for the ChatGPT plugin directory, see [its README](chatgpt/README.md)):

```bash
node scripts/check.mjs      # validates every skill and the manifests, and tests the CLI
node scripts/sync-cli.mjs   # after editing skills/watch/scripts/vn.mjs, copies it into the other skills
```

A skill is installed as one folder, so each skill carries its own copy of the script. The version is written in `.claude-plugin/plugin.json`, in `.codex-plugin/plugin.json` and in each skill's `metadata.version`; the check fails when they differ.

## Support

- Documentation: [docs.vidnavigator.com](https://docs.vidnavigator.com)
- Issues: [github.com/vidnavigator/skills/issues](https://github.com/vidnavigator/skills/issues)
- Email: support@vidnavigator.com

## License

[MIT](LICENSE)
