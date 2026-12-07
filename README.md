<p align="center">
  <img src="docs/screenshots/icone.png" alt="Ícone do LARES" width="128" height="128">
</p>

<h1 align="center">LARES 🏠</h1>

<p align="center">
  <b>Seus agentes de IA, todos em casa.</b><br>
  <b>Português (Brasil)</b> · <a href="README.en.md">English</a>
</p>

<p align="center">
  <img alt="Windows e Linux" src="https://img.shields.io/badge/Windows%20%7C%20Linux-0f0f12?style=flat-square">
  <img alt="Tauri" src="https://img.shields.io/badge/Tauri-2-24C8DB?style=flat-square&logo=tauri&logoColor=white">
  <img alt="Rust" src="https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white">
  <img alt="React" src="https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white">
</p>

<p align="center">
  <img src="docs/screenshots/conversa-claro.png" alt="Conversa com um agente, no tema claro" width="900">
</p>

O LARES é um app de desktop para criar vários agentes de IA, cada um com seu nome, personagem e pasta de trabalho, e conversar com todos num lugar só. Pense num mensageiro em que cada contato é um agente cuidando de um projeto diferente.

Cada agente pode pensar com o **Claude**, com a **DeepSeek**, com o **OpenCode**, com o **ChatGPT via Codex** ou com o **Cursor**. O app é leve (Tauri, Rust e React) e roda no **Windows** e no **Linux**.

> O nome vem dos *LARES* da Roma antiga, os espíritos que guardavam a casa.

## 📥 Baixar

As versões prontas ficam em **[Releases](https://github.com/ogabrielalves/LARES/releases/latest)**:

| Sistema | Arquivo | Como instalar |
|---|---|---|
| Windows (x64) | `LARES_*_x64-setup.exe` ou `LARES_*_x64_en-US.msi` | Execute o instalador |
| Linux (x64) | `LARES_*_amd64.AppImage` | `chmod +x` e execute |
| Linux (x64) | `LARES_*_amd64.deb` | `sudo apt install ./LARES_*_amd64.deb` |

## 🖼️ Telas

> Os agentes e as conversas dos prints são exemplos.

| Tema escuro | Novo agente |
|:---:|:---:|
| <img src="docs/screenshots/conversa-escuro.png" alt="Conversa no tema escuro"> | <img src="docs/screenshots/novo-agente.png" alt="Criando um novo agente"> |

**Abertura:** a assinatura é escrita enquanto a casinha do ícone se monta; no fim, uma onda branca revela o nome do painel.

| A casinha se montando | Assinatura final |
|:---:|:---:|
| <img src="docs/screenshots/abertura-1.png" alt="Abertura: a sala isométrica se monta"> | <img src="docs/screenshots/abertura-2.png" alt="Abertura: assinatura LARES"> |

## 📚 Sumário

- [Baixar](#-baixar)
- [Telas](#️-telas)
- [Programas e modelos](#-programas-e-modelos)
- [O que ele faz](#-o-que-ele-faz)
- [Requisitos](#-requisitos)
- [Instalando o projeto](#-instalando-o-projeto)
- [Rodando em desenvolvimento](#-rodando-em-desenvolvimento)
- [Gerando o executável](#-gerando-o-executável)
- [Primeiros passos](#-primeiros-passos)
- [Voz](#-voz)
- [Cofre, memória, instruções e habilidades](#-cofre-memória-instruções-e-habilidades)
- [Controle da máquina](#-controle-da-máquina)
- [Componentes](#-componentes)
- [Seus dados](#-seus-dados)
- [Como funciona por dentro](#-como-funciona-por-dentro)
- [Problemas comuns](#-problemas-comuns)
- [Limitações conhecidas](#-limitações-conhecidas)

## 🧠 Programas e modelos

Ao criar um agente, você escolhe o **programa** e o **modelo** que vão pensar por ele.

| Programa | Modelos | O que precisa | Como é cobrado |
|---|---|---|---|
| **Claude** | Opus, Sonnet, Haiku | Claude Code instalado e com login | Cota da assinatura (ou API) |
| **DeepSeek** | V4 Flash, V4 Pro | Claude Code instalado e uma chave da DeepSeek | Saldo pré-pago da chave |
| **OpenCode** | Os que o seu OpenCode oferece (`opencode models`) | OpenCode instalado e configurado | Pelo provedor de cada modelo |
| **Cursor** | Os que a sua conta do Cursor oferece | Cursor CLI (`cursor-agent`) instalado e com login | Cota da conta do Cursor |

Os dois rodam sobre o **Claude Code**. No agente DeepSeek, o app aponta o Claude Code para o endereço da DeepSeek compatível com a Anthropic (`https://api.deepseek.com/anthropic`). Por isso terminal, arquivos, permissões, compactação e controle de tela funcionam do mesmo jeito nos dois.

**OpenCode:** é outro programa. O app conversa com ele pelo protocolo ACP (`opencode acp`). Terminal, arquivos, permissões, retomar conversas, Cofre e controle de tela funcionam. O OpenCode cobra pela chave de cada provedor, então não há cota 5h/7d; o custo aparece como ele informa. O `/context` mostra só o total, porque o ACP não detalha o contexto por parte.

**Para usar a DeepSeek:** crie uma chave em [platform.deepseek.com](https://platform.deepseek.com/api_keys), cole em **Configurações › Integrações › DeepSeek** e use o teste de conexão. A conversa do agente mostra o saldo da conta.

**Para usar o ChatGPT**, instale o Codex CLI e o adaptador ACP:

```bash
npm install -g @openai/codex @agentclientprotocol/codex-acp
codex login
```

Escolha entrar com o ChatGPT e confira o login com `codex login status`. No LARES, selecione **Novo agente › Cérebro › ChatGPT (Codex)**. Escolha o padrão ou um dos modelos disponíveis na sua conta do Codex. O Codex só aparece como opção depois de instalado e conectado.

**ChatGPT (Codex):** também conversa pelo ACP (`codex-acp`). Terminal, arquivos, permissões, retomar conversas, compactação, Cofre e controle de tela funcionam, e a tela de Uso mostra a cota da conta. No modo Perguntar o Codex pede aprovação antes de editar; no Automático, edita na pasta de trabalho e o app aprova o resto sozinho. As Habilidades do LARES ficam de fora: o Codex lê as dele em outra pasta. O `/context` mostra só o total.

**Para usar o Cursor:** instale o [Cursor CLI](https://cursor.com/cli) e rode `cursor-agent login`.

**Cursor:** também conversa pelo ACP (`cursor-agent acp`). Há três modos: Automático, Planejar e Só leitura. O modo Perguntar não existe, porque o Cursor edita arquivos da pasta do projeto sem pedir permissão. Depois que um plano é aprovado, as edições são feitas direto e os comandos de terminal pedem permissão. O LARES usa uma pasta de configuração própria, copiada da sua, para não mudar o modelo padrão da sua CLI. O esforço pode ser escolhido nos modelos que o oferecem. A tela de Uso mostra a cota da conta; para isso o LARES lê o token do seu login do Cursor e o envia só ao próprio Cursor, por uma API não documentada. Compactação, medidor de contexto, custo por agente e Habilidades do LARES ficam de fora.

> O que um agente lê para responder é enviado ao fornecedor do modelo dele. Leve isso em conta ao escolher o programa para cada projeto.

## ✨ O que ele faz

### 🤖 Agentes

- **Quantos você quiser**, cada um com nome, título, descrição, cor e um entre 12 personagens que piscam e respiram.
- **Modelos prontos** na criação: Desenvolvedor, Pesquisador, Escritor, Designer, Analista de dados, Revisor de código e Assistente pessoal. Ou comece em branco.
- **Pasta própria** para cada agente, ou "Sem pasta" para perguntas e ajustes no PC.
- **Esforço** ajustável e troca de modelo no meio da conversa.
- **Modos de permissão:**

| Modo | Como o agente trabalha |
|---|---|
| Planejar | Monta um plano e espera você aprovar |
| Perguntar antes | Pede sua permissão antes de agir |
| Automático | Executa sozinho do começo ao fim |
| Só leitura | Lê e analisa, sem alterar nada |

### 💬 Conversa

- Lista de conversas com busca, mensagens não lidas e aviso de quem precisa de você.
- Resposta em tempo real, com as ferramentas usadas e os pedidos de permissão no próprio chat.
- Botão **Pausar**, que interrompe a tarefa atual sem encerrar o agente.
- Anexo de arquivos, ditado por voz e resposta falada.

### 📊 Acompanhamento

- **Tela de Uso:** custo por agente e por dia, totais de tokens, cotas do Claude e do ChatGPT e saldo da DeepSeek. No Claude o custo é uma estimativa pelo preço da API; na DeepSeek é medido pela queda do saldo.
- **Contexto:** quanto da memória de conversa cada agente já usou, com botão para compactar.
- **Ilha no topo da tela:** uma pílula flutuante mostra o que os agentes estão fazendo, mesmo com o app minimizado.
- **Dock lateral:** os avatares presos na borda direita, com o status de cada um.
- **Notificações do sistema** quando um agente termina, precisa de você ou dá erro (só com a janela fora de foco).
- **Tema claro e escuro.**

A ilha, o dock, o tema e as notificações são ajustados em **Configurações**.

## 📋 Requisitos

Para **usar** o app:

- Windows 10 ou 11, ou Linux (testado no Ubuntu 24.04).
- [Claude Code](https://docs.claude.com/claude-code) instalado, mesmo que você só use a DeepSeek. O app procura em `~/.local/bin/claude` (no Windows, `C:\Users\<você>\.local\bin\claude.exe`) e depois no `PATH`.
- Login no Claude Code (para agentes Claude) e/ou uma chave da DeepSeek (para agentes DeepSeek).
- No Windows, o **WebView2**, que já vem no Windows 11 e na maioria dos Windows 10 atualizados.

Para **compilar**, além disso:

- **Node.js** 18, 20 ou 22+.
- **Rust**, instalado pelo [rustup](https://rustup.rs).

### 🪟 Windows

Instale o **Build Tools do Visual Studio** com o componente "Desenvolvimento para desktop com C++". O Rust precisa dele para compilar.

### 🐧 Linux (Ubuntu/Debian)

Instale as bibliotecas do Tauri e o `cmake`, usado para compilar o programa de voz:

```bash
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev \
  libssl-dev libayatana-appindicator3-dev librsvg2-dev pkg-config cmake
```

### ✅ Conferindo

```bash
node -v
cargo -V
claude --version
```

## 📥 Instalando o projeto

```bash
git clone https://github.com/ogabrielalves/LARES.git
cd LARES
npm install
```

## 🚀 Rodando em desenvolvimento

```bash
npm run tauri dev
```

A janela do app abre e a interface recarrega sozinha quando você muda o código. Na primeira vez o Rust leva alguns minutos para compilar tudo.

### 🔍 Conferindo o código

```bash
npm run typecheck                    # tipos do TypeScript
cd src-tauri && cargo test --lib     # testes do Rust
```

| Comando | O que faz |
|---|---|
| `npm run tauri dev` | Abre o app em desenvolvimento |
| `npm run typecheck` | Confere os tipos |
| `npm run dev` | Sobe só a interface (porta 1420), sem o backend |
| `npm run build` | Gera só a interface, em `dist/` |
| `npm run tauri build` | Gera o app final |

## 📦 Gerando o executável

Cada sistema gera o seu: rode no Windows para ter o `.exe` e no Linux para ter o binário Linux.

| Quero | Sistema | Comando | Onde sai (em `src-tauri/target/release/`) |
|---|---|---|---|
| Executável solto | Windows | `npm run tauri build -- --no-bundle` | `LARES.exe` |
| Instaladores (NSIS e MSI) | Windows | `npm run tauri build` | `bundle/nsis/` e `bundle/msi/` |
| Executável solto | Linux | `npm run tauri build -- --no-bundle` | `LARES` |
| Pacote `.deb` | Linux | `npm run build:deb` | `bundle/deb/` |

A compilação final demora mais que a de desenvolvimento, porque otimiza o tamanho do programa.

### 🪟 Windows

```bash
npm run tauri build -- --no-bundle
```

Copie o `LARES.exe` para onde quiser e abra com duplo clique. Não precisa instalar nada, mas o computador precisa dos [requisitos de uso](#-requisitos).

Para instaladores, rode `npm run tauri build`: ele gera o NSIS (`bundle/nsis/`) e o MSI (`bundle/msi/`).

### 🐧 Linux

Só o executável:

```bash
npm run tauri build -- --no-bundle
./src-tauri/target/release/LARES
```

Pacote `.deb`, que instala o app e o coloca no menu de aplicativos:

```bash
npm run build:deb
sudo apt install ./src-tauri/target/release/bundle/deb/LARES_*_amd64.deb
```

Para desinstalar: `sudo apt remove lares`.

### 🚀 Publicando uma versão

O GitHub Actions monta os instaladores e cria a Release sozinho, em `.github/workflows/release.yml`:

1. Suba a versão em `package.json` e em `src-tauri/tauri.conf.json` (ex.: `0.2.0`).
2. Faça commit e envie para o `main`.
3. Crie e envie a tag com o mesmo número: `git tag v0.2.0 && git push origin v0.2.0`.
4. Acompanhe em **Actions**; no fim, os arquivos aparecem em **Releases**.

A esteira confere se a tag bate com a versão do `tauri.conf.json` e falha se não bater. Também dá para rodar à mão em **Actions › Release › Run workflow**, informando a tag.

## 👣 Primeiros passos

1. Abra **Configurações › Integrações** para verificar a instalação e o login do Claude Code.
2. Se for usar a DeepSeek, cole a chave em **Configurações › Integrações**.
3. Clique em **Novo agente** e siga as 4 etapas: Começar, Identidade, Cérebro e Trabalho.
4. Abra a conversa e peça a primeira tarefa.

## 🎤 Voz

A voz é opcional e tem duas partes.

### 📝 Você falando (ditado)

O microfone grava, percebe quando você para de falar, transcreve **no seu computador** com o `whisper.cpp` e envia. Nenhum áudio vai para a internet e não há custo.

Na primeira vez, o app pergunta se pode baixar o modelo de voz (cerca de 200 MB). No Linux não há programa pronto para baixar, então o app compila o `whisper.cpp` no seu computador, o que leva alguns minutos e exige `cmake` e `g++`.

### 🔊 O agente falando

Usa o [Fish Audio](https://fish.audio), com o modelo gratuito `s2.1-pro-free`.

1. Cole a chave em **Configurações › Integrações** e use "Testar conexão".
2. Escolha a voz de cada agente nas configurações dele, em **Voz** (dá para ouvir antes).
3. Ligue a voz pelo botão na caixa de mensagem da conversa.

Em **Configurações › Comportamento** você escolhe se o agente fala um resumo no fim ou frase por frase enquanto escreve.

> Em Área de Trabalho Remota (RDP), ative a gravação de áudio local nas opções da conexão, senão o microfone não aparece.

## 🧰 Cofre, memória, instruções e habilidades

| Recurso | Para que serve |
|---|---|
| **Cofre** | Guarda senhas, chaves e variáveis neste computador |
| **Memória** | O que cada agente lembra entre conversas |
| **Instruções** | Regras fixas de comportamento de um agente |
| **Habilidades** | Passo a passo de tipos de tarefa (skills do Claude Code) |

### 🔐 Cofre

Fica em **Configurações › Cofre**. No Windows os valores são cifrados com o DPAPI, na sua conta e no seu computador. **No Linux eles ficam em texto**, num arquivo com permissão 600.

Itens com nome de variável (ex.: `DATABASE_URL`) viram variáveis de ambiente dos agentes iniciados depois. Se você passar um segredo no chat, o agente o guarda no Cofre e um cartão avisa. Pelo Cofre o agente só lista nomes e salva itens, mas, como os valores estão no ambiente dele, um comando que ele rode consegue lê-los. Guarde ali apenas o que seus agentes podem usar.

### 💭 Memória

Cada agente guarda fatos e preferências úteis para as próximas conversas (até 40, com 400 caracteres cada). Nas configurações do agente, em **Memórias**, você vê, adiciona, edita, apaga ou desliga o registro.

### 📄 Instruções

Em **Instruções**, carregue um arquivo `.md` com as regras do agente, como um `AGENTS.md` (por exemplo, "sempre responda curto").

### 🧩 Habilidades

Em **Habilidades** você vê, cria, apaga e liga ou desliga as skills de cada agente. Elas vêm de três lugares: pessoais (`~/.claude/skills`), do projeto (`<pasta>/.claude/skills`) e sincronizadas da conta (só leitura).

## 🎮 Controle da máquina

Com a opção **Liberar controle da máquina** (configurações do agente, em **Permissões**), o agente pode ver a tela, abrir programas, clicar e digitar. Ela vem **desligada** e vale na hora.

| Estado | O que o agente faz |
|---|---|
| Desligada | Não usa mouse, teclado nem prints. Resolve por outros meios, como o terminal |
| Ligada | Usa a tela. Olhar não pede permissão; clicar e digitar seguem o modo do agente |

No Windows, a janela em que ele está mexendo ganha uma **borda e uma vinheta azul**. Os cliques passam por elas, elas ficam de fora dos prints e somem quando a resposta termina.

### 🔌 cua-driver

O LARES usa o [cua-driver](https://github.com/trycua/cua), da Cua (gratuito, licença MIT), que na maioria dos programas age nas janelas sem tirar o seu mouse do lugar. O cursor dele mostra o nome do agente.

Se ele não estiver instalado, a tela de Agentes mostra o botão **Instalar**, que roda o instalador oficial sem iniciar com o sistema, sem se conectar a outros agentes e com as estatísticas de uso desligadas. Para instalar na mão:

```bash
# Windows (PowerShell)
irm https://cua.ai/driver/install.ps1 -OutFile install.ps1
powershell -ExecutionPolicy Bypass -File install.ps1 -NoAutoStart -NoConnect

# Linux
curl -fsSL https://cua.ai/driver/install.sh | bash -s -- --no-connect --no-test
```

Sem o cua-driver, o Windows usa um controle próprio mais simples, que mexe no seu mouse de verdade. No Linux, os agentes ficam sem acesso à tela.

Para usar outro executável, defina `LARES_CUA_DRIVER` com o caminho, ou `LARES_CUA_DRIVER=off` para não usar. A extensão opcional `cua-perception` tem licença AGPL e fica bloqueada no LARES.

## 🔧 Componentes

Em **Configurações › Componentes** fica tudo o que o LARES usa no computador. Cada item é testado de verdade, ao abrir a aba e no botão **Verificar de novo**.

- **Seu computador:** sistema, processador, memória e placa de vídeo. Se o driver de vídeo tiver mais de um ano, aparece o link do fabricante (o app não instala drivers).
- **Essencial:** Claude Code, com versão, caminho e login.
- **Voz (ouvir você):** motor de transcrição, aceleração por GPU e modelos Small (190 MB) ou Turbo (574 MB, mais preciso). **Ativar GPU** compila o `whisper.cpp` com Vulkan (cerca de 3 min; usa o Build Tools e o CMake, e instala antes o Vulkan SDK). Placas NVIDIA no Windows também podem baixar o motor CUDA pronto. **Testar velocidade no meu PC** sugere a melhor combinação.
- **Voz (agente falando):** estado da chave do Fish Audio, sem gerar áudio.
- **Controle de tela:** controle próprio (Windows) e cua-driver.
- **Para compilar:** Node.js, Rust, Build Tools e WebView2.

Nada é instalado sem clique: antes aparecem tamanho, licença, origem e se vai pedir administrador. No Linux, o que precisa de `sudo` aparece como comando para copiar.

Relatório pelo terminal: `cd src-tauri && cargo test --lib relatorio -- --ignored --nocapture`.

## 📁 Seus dados

Tudo fica em `%LOCALAPPDATA%\LARES` (Windows) ou `~/.local/share/LARES` (Linux).

| Arquivo ou pasta | Conteúdo |
|---|---|
| `agents/` | Um arquivo por agente: configuração, instruções, voz e histórico |
| `memory/` | Memórias de cada agente |
| `config.json` | Opções e chaves da DeepSeek e do Fish Audio (**em texto**) |
| `vault.json` | Cofre |
| `deepseek_usage.json` | Gasto medido da DeepSeek |
| `whisper/` | Programa e modelos de voz |
| `logs/` | Saída da compilação com GPU |

- Os **históricos não são cifrados**: o que você escreve no chat fica legível no disco.
- Fechar o app encerra os processos, mas agentes e conversas voltam na próxima abertura.
- **Limpar conversa** zera o histórico de um agente. O arquivo dele só some quando você apaga o agente.
- Ao reabrir, o agente retoma a conversa (`claude --resume`). Essa parte é guardada pelo Claude Code em `~/.claude/projects`, que por padrão apaga conversas paradas há mais de 30 dias (`cleanupPeriodDays`). Nesse caso o histórico continua no chat e um aviso mostra que o agente começou do zero.

### 🔄 Vindo do Claudios

O app se chamava **Claudios**. Na primeira abertura, o LARES move os dados antigos para as pastas novas e passa a cifrar o Cofre com a chave nova. Feche o app antigo antes e não volte a usá-lo depois.

## 🔩 Como funciona por dentro

```
src/              interface em React + TypeScript
  components/       atoms, molecules, organisms e templates (Atomic Design)
  pages/            Agentes, Conversa, Novo agente, Uso, Configurações...
  stores/           estado com Zustand
  services/         a única camada que conversa com o backend
src-tauri/src/    backend em Rust (Tauri)
  commands/         o que a interface pode chamar
  services/         gerenciador dos agentes
  domain/           tipos e validações
  infra/            processo do Claude Code, DeepSeek, voz, Cofre, memória, histórico
  computer/         controle da máquina (cua-driver e marcação azul)
  prompts/          instruções que os agentes recebem
```

Cada agente é um processo próprio do Claude Code em segundo plano, e o app fala com ele pelo modo de streaming (`stream-json`).

O próprio executável também serve duas ferramentas aos agentes, via MCP:

| Servidor | Como é iniciado | O que oferece |
|---|---|---|
| `lares` | `--vault-mcp` | Cofre e memória |
| `computer` | `--computer-mcp` | Tela, mouse e teclado |

No Windows, os processos ficam presos a um Job Object, então nenhum sobra rodando se o app fechar de forma inesperada. No Linux eles são encerrados no fechamento normal, mas podem sobrar se o app travar.

## 🆘 Problemas comuns

| Problema | O que fazer |
|---|---|
| "O Claude Code não está instalado" | Instale, confira com `claude --version` e abra a tela de novo |
| Agente DeepSeek não inicia | Confira a chave e o saldo em **Configurações › Integrações** |
| Erro de compilação no Windows sobre `link.exe` | Instale o Build Tools com "Desenvolvimento para desktop com C++" |
| `tauri dev` reclama da porta 1420 | Feche o outro processo que está usando a porta |
| Build falha depois de mover ou renomear a pasta | Rode `cargo clean` dentro de `src-tauri` |
| Microfone não aparece por RDP | Ative a gravação de áudio local na conexão |

## 🚧 Limitações conhecidas

- No Linux, só o Ubuntu 24.04 foi testado. Microfone, controle da máquina e instalação do cua-driver ainda não foram testados lá.
- A borda e a vinheta azul só existem no Windows.
- Alguns programas, como terminais, não aceitam digitação em segundo plano. Neles o agente traz a janela para a frente por um instante.
- A cota do Claude (5 horas e semanal) depende do que o Claude Code informa.
- O ditado foi testado com áudio simulado; a detecção de silêncio pode precisar de ajuste.

## 📄 Licença

O LARES é gratuito e o código é aberto para ler, estudar, modificar e compartilhar, sob a [PolyForm Noncommercial 1.0.0](LICENSE). Não é permitido nenhum uso comercial, como vender o programa ou versões modificadas.

---

Feito com carinho e bastante café ☕
