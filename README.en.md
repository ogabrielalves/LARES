<p align="center">
  <img src="docs/screenshots/icone.png" alt="LARES icon" width="128" height="128">
</p>

<h1 align="center">LARES 🏠</h1>

<p align="center">
  <b>Your AI agents, all at home.</b><br>
  <a href="README.md">Português (Brasil)</a> · <b>English</b>
</p>

<p align="center">
  <img alt="Windows e Linux" src="https://img.shields.io/badge/Windows%20%7C%20Linux-0f0f12?style=flat-square">
  <img alt="Tauri" src="https://img.shields.io/badge/Tauri-2-24C8DB?style=flat-square&logo=tauri&logoColor=white">
  <img alt="Rust" src="https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white">
  <img alt="React" src="https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white">
</p>

<p align="center">
  <img src="docs/screenshots/conversa-claro.png" alt="Chat with an agent, light theme" width="900">
</p>

LARES is a desktop app for creating several AI agents, each with its own name, character and working folder, and talking to all of them in one place. Think of a messenger where every contact is an agent taking care of a different project.

Each agent can think with **Claude**, **DeepSeek**, **OpenCode**, **ChatGPT via Codex**, or **Cursor**. The app is lightweight (Tauri, Rust and React) and runs on **Windows** and **Linux**.

> The name comes from the *Lares* of ancient Rome, the spirits that guarded the home.

## 📥 Download

Ready-made versions are in **[Releases](https://github.com/ogabrielalves/LARES/releases/latest)**:

| System | File | How to install |
|---|---|---|
| Windows (x64) | `LARES_*_x64-setup.exe` or `LARES_*_x64_en-US.msi` | Run the installer |
| Linux (x64) | `LARES_*_amd64.AppImage` | `chmod +x` and run |
| Linux (x64) | `LARES_*_amd64.deb` | `sudo apt install ./LARES_*_amd64.deb` |

## 🖼️ Screenshots

> The agents and chats in these screenshots are examples.

| Dark theme | New agent |
|:---:|:---:|
| <img src="docs/screenshots/conversa-escuro.png" alt="Chat in the dark theme"> | <img src="docs/screenshots/novo-agente.png" alt="Creating a new agent"> |

**Opening animation:** the signature is written while the house from the icon builds itself; at the end, a white wave reveals the panel's name.

| The house building itself | Final signature |
|:---:|:---:|
| <img src="docs/screenshots/abertura-1.png" alt="Opening: the isometric room builds itself"> | <img src="docs/screenshots/abertura-2.png" alt="Opening: LARES signature"> |

> 🇧🇷 The app's interface is in Brazilian Portuguese. In this document, on-screen labels are written exactly as they appear in the app, with a translation in parentheses when they first show up.

## 📚 Contents

- [Download](#-download)
- [Screenshots](#️-screenshots)
- [Programs and models](#-programs-and-models)
- [What it does](#-what-it-does)
- [Requirements](#-requirements)
- [Installing the project](#-installing-the-project)
- [Running in development](#-running-in-development)
- [Building the executable](#-building-the-executable)
- [First steps](#-first-steps)
- [Voice](#-voice)
- [Vault, memory, instructions and skills](#-vault-memory-instructions-and-skills)
- [Computer control](#-computer-control)
- [Components](#-components)
- [Your data](#-your-data)
- [How it works inside](#-how-it-works-inside)
- [Troubleshooting](#-troubleshooting)
- [Known limitations](#-known-limitations)

## 🧠 Programs and models

When you create an agent, you pick the **program** and the **model** that will do its thinking.

| Program | Models | What it needs | How it is billed |
|---|---|---|---|
| **Claude** | Opus, Sonnet, Haiku | Claude Code installed and logged in | Subscription quota (or API) |
| **DeepSeek** | V4 Flash, V4 Pro | Claude Code installed and a DeepSeek key | Prepaid balance of the key |
| **OpenCode** | Whatever your OpenCode offers (`opencode models`) | OpenCode installed and configured | By each model's provider |
| **Cursor** | Whatever your Cursor account offers | Cursor CLI (`cursor-agent`) installed and logged in | Cursor account quota |

Both run on top of **Claude Code**. For a DeepSeek agent, the app points Claude Code to DeepSeek's Anthropic-compatible endpoint (`https://api.deepseek.com/anthropic`). That is why the terminal, files, permissions, compaction and screen control work the same way in both.

**OpenCode:** a separate program. The app talks to it over the ACP protocol (`opencode acp`). Terminal, files, permissions, resuming conversations, the Vault and screen control work. OpenCode bills each provider's key, so there is no 5h/7d quota; cost is shown as OpenCode reports it. `/context` only shows the total, because ACP does not break the context down.

**To use DeepSeek:** create a key at [platform.deepseek.com](https://platform.deepseek.com/api_keys), paste it in **Configurações › Integrações › DeepSeek** (Settings › Integrations) and run the connection test. The agent's conversation shows the account balance.

**To use ChatGPT**, install the Codex CLI and ACP adapter:

```bash
npm install -g @openai/codex @agentclientprotocol/codex-acp
codex login
```

Choose ChatGPT sign-in and verify it with `codex login status`. In LARES, select **Novo agente › Cérebro › ChatGPT (Codex)** (New agent › Brain › ChatGPT). Choose the default or one of the models available to your Codex account. Codex only shows up as an option once it is installed and signed in.

**ChatGPT (Codex):** also talks over ACP (`codex-acp`). Terminal, files, permissions, resuming conversations, compaction, the Vault and screen control work, and the Usage screen shows the account quota. In Ask mode Codex asks before editing; in Automatic it edits inside the workspace and the app approves everything else. LARES Skills are left out: Codex reads its own from a different folder. `/context` only shows the total.

**To use Cursor:** install the [Cursor CLI](https://cursor.com/cli) and run `cursor-agent login`.

**Cursor:** also talks over ACP (`cursor-agent acp`). It has three modes: Automatic, Plan and Read-only. There is no Ask mode, because Cursor edits files in the project folder without asking. Once a plan is approved, edits are made directly and terminal commands ask for permission. LARES uses its own configuration folder, copied from yours, so your CLI's default model is not changed. Effort can be chosen on the models that offer it. The Usage screen shows the account quota; to do that LARES reads your Cursor login token and sends it only to Cursor itself, through an undocumented API. Compaction, the context meter, per-agent cost and LARES Skills are left out.

> Whatever an agent reads in order to answer is sent to its model provider. Keep that in mind when choosing the program for each project.

## ✨ What it does

### 🤖 Agents

- **As many as you want**, each with a name, title, description, color and one of 12 characters that blink and breathe.
- **Ready-made templates** at creation: Desenvolvedor (Developer), Pesquisador (Researcher), Escritor (Writer), Designer, Analista de dados (Data analyst), Revisor de código (Code reviewer) and Assistente pessoal (Personal assistant). Or start from scratch.
- **A folder of its own** for each agent, or "Sem pasta" (No folder) for questions and tweaks on your PC.
- Adjustable **effort**, and you can switch models in the middle of a conversation.
- **Permission modes:**

| Mode | How the agent works |
|---|---|
| Planejar (Plan) | Draws up a plan and waits for your approval |
| Perguntar antes (Ask first) | Asks for your permission before acting |
| Automático (Automatic) | Works on its own from start to finish |
| Só leitura (Read only) | Reads and analyzes without changing anything |

### 💬 Conversation

- Conversation list with search, unread messages and a notice of who needs you.
- Real-time replies, with the tools used and permission requests right in the chat.
- **Pausar** (Pause) button, which interrupts the current task without shutting the agent down.
- File attachments, voice dictation and spoken replies.

### 📊 Monitoring

- **Usage screen:** cost per agent and per day, token totals, Claude and ChatGPT quotas, and DeepSeek balance. For Claude the cost is an estimate based on API pricing; for DeepSeek it is measured by the drop in the balance.
- **Context:** how much of its conversation memory each agent has used, with a button to compact it.
- **Island at the top of the screen:** a floating pill shows what the agents are doing, even with the app minimized.
- **Side dock:** the avatars pinned to the right edge, each with its status.
- **System notifications** when an agent finishes, needs you or hits an error (only when the window is not focused).
- **Light and dark themes.**

The island, dock, theme and notifications are adjusted in **Configurações** (Settings).

## 📋 Requirements

To **use** the app:

- Windows 10 or 11, or Linux (tested on Ubuntu 24.04).
- [Claude Code](https://docs.claude.com/claude-code) installed, even if you only use DeepSeek. The app looks for it at `~/.local/bin/claude` (on Windows, `C:\Users\<you>\.local\bin\claude.exe`) and then in the `PATH`.
- A Claude Code login (for Claude agents) and/or a DeepSeek key (for DeepSeek agents).
- On Windows, **WebView2**, which already ships with Windows 11 and most up-to-date Windows 10 installs.

To **build** it, you also need:

- **Node.js** 18, 20 or 22+.
- **Rust**, installed through [rustup](https://rustup.rs).

### 🪟 Windows

Install the **Visual Studio Build Tools** with the "Desktop development with C++" workload. Rust needs it to compile.

### 🐧 Linux (Ubuntu/Debian)

Install the Tauri libraries and `cmake`, used to compile the voice program:

```bash
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev \
  libssl-dev libayatana-appindicator3-dev librsvg2-dev pkg-config cmake
```

### ✅ Checking

```bash
node -v
cargo -V
claude --version
```

## 📥 Installing the project

```bash
git clone https://github.com/ogabrielalves/LARES.git
cd LARES
npm install
```

## 🚀 Running in development

```bash
npm run tauri dev
```

The app window opens and the interface reloads by itself when you change the code. The first time, Rust takes a few minutes to compile everything.

### 🔍 Checking the code

```bash
npm run typecheck                    # TypeScript types
cd src-tauri && cargo test --lib     # Rust tests
```

| Command | What it does |
|---|---|
| `npm run tauri dev` | Opens the app in development |
| `npm run typecheck` | Checks the types |
| `npm run dev` | Starts only the interface (port 1420), without the backend |
| `npm run build` | Builds only the interface, into `dist/` |
| `npm run tauri build` | Builds the final app |

## 📦 Building the executable

Each system builds its own: run it on Windows to get the `.exe` and on Linux to get the Linux binary.

| I want | System | Command | Output (inside `src-tauri/target/release/`) |
|---|---|---|---|
| Standalone executable | Windows | `npm run tauri build -- --no-bundle` | `LARES.exe` |
| Installers (NSIS and MSI) | Windows | `npm run tauri build` | `bundle/nsis/` and `bundle/msi/` |
| Standalone executable | Linux | `npm run tauri build -- --no-bundle` | `LARES` |
| `.deb` package | Linux | `npm run build:deb` | `bundle/deb/` |

The final build takes longer than the development one, because it optimizes the program size.

### 🪟 Windows

```bash
npm run tauri build -- --no-bundle
```

Copy `LARES.exe` wherever you like and double-click it. Nothing needs to be installed, but the computer must meet the [usage requirements](#-requirements).

For installers, run `npm run tauri build`: it generates the NSIS (`bundle/nsis/`) and the MSI (`bundle/msi/`).

### 🐧 Linux

Executable only:

```bash
npm run tauri build -- --no-bundle
./src-tauri/target/release/LARES
```

A `.deb` package, which installs the app and adds it to the applications menu:

```bash
npm run build:deb
sudo apt install ./src-tauri/target/release/bundle/deb/LARES_*_amd64.deb
```

To uninstall: `sudo apt remove lares`.

### 🚀 Publishing a version

GitHub Actions builds the installers and creates the Release by itself, from `.github/workflows/release.yml`:

1. Bump the version in `package.json` and `src-tauri/tauri.conf.json` (e.g. `0.2.0`).
2. Commit and push to `main`.
3. Create and push a tag with the same number: `git tag v0.2.0 && git push origin v0.2.0`.
4. Follow it in **Actions**; when it finishes, the files show up in **Releases**.

The workflow checks that the tag matches the `tauri.conf.json` version and fails otherwise. You can also run it by hand in **Actions › Release › Run workflow**, entering the tag.

## 👣 First steps

1. Open **Configurações › Integrações** (Settings › Integrations) to verify Claude Code installation and sign-in.
2. If you are going to use DeepSeek, paste the key in **Configurações › Integrações** (Settings › Integrations).
3. Click **Novo agente** (New agent) and follow the 4 steps: Começar (Start), Identidade (Identity), Cérebro (Brain) and Trabalho (Work).
4. Open the conversation and ask for the first task.

## 🎤 Voice

Voice is optional and has two parts.

### 📝 You speaking (dictation)

The microphone records, notices when you stop talking, transcribes **on your computer** with `whisper.cpp` and sends the message. No audio goes to the internet and there is no cost.

The first time, the app asks whether it may download the voice model (about 200 MB). On Linux there is no prebuilt program to download, so the app compiles `whisper.cpp` on your computer, which takes a few minutes and requires `cmake` and `g++`.

### 🔊 The agent speaking

Uses [Fish Audio](https://fish.audio), with the free `s2.1-pro-free` model.

1. Paste the key in **Configurações › Integrações** and use "Testar conexão" (Test connection).
2. Choose each agent's voice in its settings, under **Voz** (Voice). You can preview it first.
3. Turn voice on with the button in the conversation's message box.

In **Configurações › Comportamento** (Settings › Behavior) you choose whether the agent speaks a summary at the end or sentence by sentence as it writes.

> Over Remote Desktop (RDP), enable local audio recording in the connection options, otherwise the microphone does not show up.

## 🧰 Vault, memory, instructions and skills

| Feature | What it is for |
|---|---|
| **Cofre** (Vault) | Keeps passwords, keys and variables on this computer |
| **Memória** (Memory) | What each agent remembers between conversations |
| **Instruções** (Instructions) | Fixed behavior rules for an agent |
| **Habilidades** (Skills) | Step-by-step guides for kinds of tasks (Claude Code skills) |

### 🔐 Vault

Found in **Configurações › Cofre**. On Windows the values are encrypted with DPAPI, tied to your account and your computer. **On Linux they are stored in plain text**, in a file with 600 permissions.

Items named like variables (e.g. `DATABASE_URL`) become environment variables for agents started afterwards. If you pass a secret in the chat, the agent stores it in the Vault and a card tells you. Through the Vault the agent can only list names and save items, but since the values are in its environment, a command it runs can read them. Only keep there what your agents are allowed to use.

### 💭 Memory

Each agent keeps facts and preferences that will be useful in future conversations (up to 40, with 400 characters each). In the agent's settings, under **Memórias** (Memories), you can view, add, edit, delete or turn off recording.

### 📄 Instructions

Under **Instruções**, load a `.md` file with the agent's rules, such as an `AGENTS.md` (for example, "always answer briefly").

### 🧩 Skills

Under **Habilidades** you can view, create, delete and enable or disable each agent's skills. They come from three places: personal (`~/.claude/skills`), from the project (`<folder>/.claude/skills`) and synced from your account (read only).

## 🎮 Computer control

With the **Liberar controle da máquina** (Allow computer control) option, found in the agent's settings under **Permissões** (Permissions), the agent can see the screen, open programs, click and type. It is **off** by default and takes effect immediately.

| State | What the agent does |
|---|---|
| Off | Uses no mouse, keyboard or screenshots. Solves things by other means, such as the terminal |
| On | Uses the screen. Looking requires no permission; clicking and typing follow the agent's mode |

On Windows, the window it is working on gets a **blue border and vignette**. Clicks pass through them, they are left out of screenshots and they disappear when the reply ends.

### 🔌 cua-driver

LARES uses [cua-driver](https://github.com/trycua/cua), by Cua (free, MIT license), which in most programs acts on windows without moving your mouse. Its cursor shows the agent's name.

If it is not installed, the agents screen shows an **Instalar** (Install) button, which runs the official installer without starting with the system, without connecting to other agents and with usage statistics turned off. To install it by hand:

```bash
# Windows (PowerShell)
irm https://cua.ai/driver/install.ps1 -OutFile install.ps1
powershell -ExecutionPolicy Bypass -File install.ps1 -NoAutoStart -NoConnect

# Linux
curl -fsSL https://cua.ai/driver/install.sh | bash -s -- --no-connect --no-test
```

Without cua-driver, Windows uses a simpler built-in control that moves your real mouse. On Linux, agents have no access to the screen.

To use another executable, set `LARES_CUA_DRIVER` to its path, or `LARES_CUA_DRIVER=off` to not use it. The optional `cua-perception` extension is AGPL-licensed and is blocked in LARES.

## 🔧 Components

**Configurações › Componentes** lists everything LARES uses on the computer. Each item is actually tested, both when you open the tab and with the **Verificar de novo** (Check again) button.

- **Your computer:** system, processor, memory and graphics card. If the video driver is more than a year old, a link to the manufacturer shows up (the app does not install drivers).
- **Essential:** Claude Code, with version, path and login.
- **Voice (hearing you):** transcription engine, GPU acceleration and the Small (190 MB) or Turbo (574 MB, more accurate) models. **Ativar GPU** (Enable GPU) compiles `whisper.cpp` with Vulkan (about 3 min; it uses the Build Tools and CMake, and installs the Vulkan SDK first). NVIDIA cards on Windows can also download the prebuilt CUDA engine. **Testar velocidade no meu PC** (Test speed on my PC) suggests the best combination.
- **Voice (agent speaking):** status of the Fish Audio key, without generating audio.
- **Screen control:** built-in control (Windows) and cua-driver.
- **For building:** Node.js, Rust, Build Tools and WebView2.

Nothing is installed without a click: size, license, source and whether administrator rights will be requested are shown first. On Linux, anything that needs `sudo` appears as a command for you to copy.

Report from the terminal: `cd src-tauri && cargo test --lib relatorio -- --ignored --nocapture`.

## 📁 Your data

Everything is stored in `%LOCALAPPDATA%\LARES` (Windows) or `~/.local/share/LARES` (Linux).

| File or folder | Contents |
|---|---|
| `agents/` | One file per agent: configuration, instructions, voice and history |
| `memory/` | Each agent's memories |
| `config.json` | Options and the DeepSeek and Fish Audio keys (**in plain text**) |
| `vault.json` | Vault |
| `deepseek_usage.json` | Measured DeepSeek spending |
| `whisper/` | Voice program and models |
| `logs/` | Output of the GPU build |

- **Histories are not encrypted**: what you write in the chat is readable on disk.
- Closing the app ends the processes, but agents and conversations come back the next time you open it.
- **Limpar conversa** (Clear conversation) resets an agent's history. Its file is only removed when you delete the agent.
- On reopening, the agent resumes the conversation (`claude --resume`). That part is stored by Claude Code in `~/.claude/projects`, which by default deletes conversations idle for more than 30 days (`cleanupPeriodDays`). In that case the history stays in the chat and a notice tells you the agent started from scratch.

### 🔄 Coming from Claudios

The app used to be called **Claudios**. The first time it opens, LARES moves the old data to the new folders and starts encrypting the Vault with the new key. Close the old app beforehand and do not use it again afterwards.

## 🔩 How it works inside

```
src/              interface in React + TypeScript
  components/       atoms, molecules, organisms and templates (Atomic Design)
  pages/            Agents, Conversation, New agent, Usage, Settings...
  stores/           state with Zustand
  services/         the only layer that talks to the backend
src-tauri/src/    backend in Rust (Tauri)
  commands/         what the interface can call
  services/         agent manager
  domain/           types and validations
  infra/            Claude Code process, DeepSeek, voice, Vault, memory, history
  computer/         computer control (cua-driver and blue highlight)
  prompts/          instructions the agents receive
```

Each agent is its own Claude Code process in the background, and the app talks to it through streaming mode (`stream-json`).

The executable itself also serves two tools to the agents, via MCP:

| Server | How it is started | What it offers |
|---|---|---|
| `lares` | `--vault-mcp` | Vault and memory |
| `computer` | `--computer-mcp` | Screen, mouse and keyboard |

On Windows, the processes are attached to a Job Object, so none is left running if the app closes unexpectedly. On Linux they are ended on a normal shutdown, but may be left behind if the app crashes.

## 🆘 Troubleshooting

| Problem | What to do |
|---|---|
| "O Claude Code não está instalado" (Claude Code is not installed) | Install it, check with `claude --version` and open the screen again |
| DeepSeek agent does not start | Check the key and the balance in **Configurações › Integrações** |
| Windows build error about `link.exe` | Install the Build Tools with "Desktop development with C++" |
| `tauri dev` complains about port 1420 | Close the other process using the port |
| Build fails after moving or renaming the folder | Run `cargo clean` inside `src-tauri` |
| Microphone does not show up over RDP | Enable local audio recording in the connection |

## 🚧 Known limitations

- On Linux, only Ubuntu 24.04 has been tested. The microphone, computer control and cua-driver installation have not been tested there yet.
- The blue border and vignette exist only on Windows.
- Some programs, such as terminals, do not accept background typing. In those, the agent brings the window to the front for a moment.
- The Claude quota (5-hour and weekly) depends on what Claude Code reports.
- Dictation was tested with simulated audio; silence detection may need tuning.

## 📄 License

LARES is free and its source is open to read, study, modify and share, under the [PolyForm Noncommercial 1.0.0](LICENSE). No commercial use is allowed, such as selling the program or modified versions.

---

Made with care and plenty of coffee ☕
