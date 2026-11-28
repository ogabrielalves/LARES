# Claudios 🤖

O Claudios é um programa de desktop para você abrir vários Claude Code ao mesmo tempo, cada um na sua pasta, e conversar com todos num lugar só. Pense num mensageiro em que cada contato é um agente trabalhando num projeto diferente, enquanto você acompanha e responde cada um.

Ele é leve (feito com Tauri, Rust e React), tem cara de app de Mac e roda no Windows e no Linux (testado no Ubuntu 24.04).

## O que ele faz

- **Vários Claudes ao mesmo tempo.** Cada um tem nome, cor, acessório, pasta de trabalho e um modo de permissão: Planejar, Perguntar antes, Automático ou Só leitura.
- **Agentes e conversa.** Na tela de Agentes você vê a lista de conversas, com quem precisa de você e as mensagens não lidas. Na conversa, você acompanha as respostas, as ferramentas usadas e responde aos pedidos de permissão.
- **Orquestração.** Abra quantos agentes quiser. O botão Pausar interrompe o que o Claude está fazendo naquele momento, sem fechá-lo.
- **Personalidade.** Carregue um arquivo `.md` que diz ao Claude quem ele é e como deve trabalhar, por exemplo "especialista em backend com Java".
- **Uso e contexto.** Barras mostram o uso da sua cota (janela de 5 horas e semanal) e quanto do contexto cada Claude já gastou.
- **Falar em vez de digitar.** O microfone grava, entende quando você para de falar, transcreve no seu próprio computador e envia a mensagem.
- **Resposta por voz.** Se você ligar, o Claude responde em voz alta, com emoção, usando o Fish Audio. Uma janela de conversa por voz abre quando o áudio vai sair.
- **Texto em tempo real.** A resposta aparece enquanto o Claude escreve, e a lista de agentes mostra a prévia.
- **Anexar arquivos**, pelo clipe ao lado do microfone.
- **Ilha no topo da tela.** Uma pílula flutuante, centralizada no topo do monitor principal, mostra o que os Claudes estão fazendo, mesmo com o app minimizado. Ao passar o mouse ela se expande com uma animação e mostra a lista de Claudes, com botões para pausar e abrir a conversa; também abre sozinha quando um Claude precisa de você. Dá para desligar em Configurações > Aparência.
- **Dock lateral.** Uma barra presa na borda direita da tela com o avatar de cada Claude e uma bolinha de status. Ao passar o mouse num Claude, aparece um cartão com o que ele está fazendo e os botões Pausar e Abrir conversa; o botão + cria um Claude novo. Dá para desligar em Configurações > Aparência.
- **Notificações do sistema** quando um Claude termina, precisa de você ou dá erro (só com a janela fora de foco).
- **Claude ou DeepSeek.** Ao criar um agente você escolhe quem roda ele: o Claude (sua conta do Claude) ou a DeepSeek (V4 Flash ou V4 Pro). Os dois rodam no Claude Code instalado; a DeepSeek usa o endereço compatível com a Anthropic (`https://api.deepseek.com/anthropic`) e a chave colada em Configurações › Integrações › DeepSeek. A conversa de um agente DeepSeek mostra o saldo da conta.
- **Configurações por Claude:** modelo (Opus, Sonnet ou Haiku), esforço, voz própria e botão para compactar o contexto.
- **Tema claro e escuro**, animações e um boneco que reage ao que o Claude está fazendo. Quando ele precisa de você, aparece um sininho na etiqueta de status.
- **Controle da máquina.** Com a chave "Liberar controle da máquina" ligada na conversa, o Claude abre programas, clica, digita e lê as janelas, usando o [cua-driver](https://github.com/trycua/cua). Uma borda e uma vinheta azul marcam a janela em que ele está mexendo. Veja [Controle da máquina](#controle-da-máquina-cua-driver).

Quando você fecha o app, os processos dos Claudes são encerrados, mas os agentes e as conversas ficam guardados e voltam na próxima abertura. Veja [Conversas guardadas](#conversas-guardadas).

## Conversas guardadas

Cada agente fica num arquivo em `%LOCALAPPDATA%\Claudios\agents` (no Linux, `~/.local/share/Claudios/agents`), com a configuração, a personalidade, a voz e o histórico do chat. O arquivo só é apagado quando você apaga o agente. A opção **Limpar conversa** do menu continua zerando o histórico daquele agente.

Ao reabrir, o Claude retoma a conversa de onde parou (`claude --resume`). Essa memória é guardada pelo próprio Claude Code em `~/.claude/projects`, que por padrão apaga conversas paradas há mais de 30 dias (opção `cleanupPeriodDays`). Se isso acontecer, o histórico continua no chat e um aviso mostra que o Claude começou do zero.

Os arquivos não são cifrados: o que você escreve no chat fica legível no disco.

## Antes de começar

O Claudios roda no Windows 10 ou 11 e no Linux. Em qualquer um deles você vai precisar de:

- **Claude Code** instalado e com login feito. O app procura o programa em `~/.local/bin/claude` (no Windows, `C:\Users\<você>\.local\bin\claude.exe`) e, se não achar, usa o `claude` do PATH.
- **Node.js** 18 ou mais novo.
- **Rust** (instale pelo [rustup](https://rustup.rs)).

**No Windows**, também:

- **Build Tools do Visual Studio** com o componente "Desenvolvimento para desktop com C++". O Rust no Windows precisa dele para compilar.
- **WebView2**, que já vem no Windows 11 e na maioria dos Windows 10 atualizados.

**No Linux (Ubuntu/Debian)**, instale as bibliotecas do Tauri e o `cmake` (usado para compilar o programa de voz):

```bash
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev \
  libssl-dev libayatana-appindicator3-dev librsvg2-dev pkg-config cmake
```

Se quiser conferir se o básico está certo, estes comandos devem mostrar versões:

```bash
node -v
cargo -V
claude --version
```

## Clonando o projeto

```bash
git clone <endereço-do-repositório>
cd CLAUDIOS
npm install
```

## Rodando em modo de desenvolvimento

```bash
npm run tauri dev
```

Isso abre a janela do app e recarrega a interface sozinho quando você mexe no código. Na primeira vez o Rust leva alguns minutos para compilar tudo. Depois fica rápido.

## Conferindo o código

```bash
npm run typecheck          # confere os tipos do TypeScript
cd src-tauri && cargo test --lib   # roda os testes do Rust
```

## Gerando o executável no Windows 📦

Para gerar só o `.exe`, sem instalador:

```bash
npm run tauri build -- --no-bundle
```

O arquivo fica em `src-tauri/target/release/claudios.exe`. Pode copiar para onde quiser e abrir com duplo clique. Não precisa instalar nada.

Para gerar também um instalador do Windows (NSIS):

```bash
npm run tauri build
```

O instalador aparece em `src-tauri/target/release/bundle/nsis/`. Essa parte eu ainda não testei, então se der algum problema, vale começar pelo `.exe` simples.

## Gerando o executável no Linux 🐧

Para gerar só o executável:

```bash
npm run tauri build -- --no-bundle
```

O arquivo fica em `src-tauri/target/release/claudios`.

Para gerar o pacote `.deb`, que instala o app e coloca o Claudios no menu de aplicativos:

```bash
npm run tauri build -- --bundles deb
sudo dpkg -i src-tauri/target/release/bundle/deb/Claudios_*_amd64.deb
```

Se o `dpkg` disser que o arquivo está corrompido ("mau cabeçalho de arquivo" / "bad archive header"), o seu usuário tem um UID grande demais para o formato do pacote (comum em usuários de domínio). Nesse caso, monte o `.deb` de novo com o `dpkg-deb`, a partir da pasta que o Tauri deixa pronta:

```bash
cd src-tauri/target/release/bundle/deb
rm -rf pkg && mkdir -p pkg/DEBIAN
cp -a Claudios_*_amd64/data/. pkg/
cp Claudios_*_amd64/control/control pkg/DEBIAN/
dpkg-deb --root-owner-group -b pkg Claudios_amd64.deb
sudo dpkg -i Claudios_amd64.deb
```

Para desinstalar: `sudo apt remove claudios`.

## Configurando a voz

A voz é opcional e funciona em duas partes.

**Falar com o Claude (microfone).** Nada para configurar. Na primeira vez que você clicar no microfone, o app pergunta se pode baixar o modelo de voz (cerca de 200 MB, uma vez só). Depois disso tudo roda no seu computador, sem custo e sem mandar o áudio para a internet. Ele fica em `%LOCALAPPDATA%\Claudios\whisper` (no Linux, `~/.local/share/Claudios/whisper`).

No Linux não existe o programa de voz pronto para baixar, então na primeira vez o app baixa o código do `whisper.cpp` e compila no seu computador. Isso leva alguns minutos a mais e precisa do `cmake` e do `g++` instalados.

**O Claude falando com você.** Clique na engrenagem ⚙️ na barra lateral para abrir as Configurações e, em Integrações, cole a chave do [Fish Audio](https://fish.audio) e use o botão "Testar conexão". A chave fica salva só no seu computador, em `%LOCALAPPDATA%\Claudios\config.json` (no Linux, `~/.local/share/Claudios/config.json`). A voz é de cada Claude: escolha em **Configurações do Claude > Voz** (dá para testar cada uma antes); todo Claude novo já começa com uma. Depois, na conversa de cada Claude, ligue **Responder por voz** no painel Voz. O app usa o modelo gratuito `s2.1-pro-free` do Fish Audio. Em Configurações você também escolhe se o Claude fala um resumo no fim ou frase por frase enquanto escreve.

Se o seu Windows estiver numa Área de Trabalho Remota (RDP), lembre de ativar a gravação de áudio local nas opções da conexão, senão o microfone não aparece.

## Componentes

Em **Configurações › Componentes** fica tudo o que o Claudios usa no seu PC, se está funcionando e o que dá para melhorar. A verificação roda ao abrir a aba e no botão **Verificar de novo**, e cada item é testado de verdade (o programa é executado), não só procurado no disco.

- **Seu computador:** sistema, processador, memória e placa de vídeo, base para as recomendações. Se o driver de vídeo tiver mais de um ano, aparece o link do site do fabricante (o app nunca instala driver).
- **Essencial:** o Claude Code, com versão, caminho e se o login está feito.
- **Voz · ouvir você:** o motor de transcrição, a aceleração por GPU e os modelos (Small, 190 MB, ou Turbo, 574 MB, mais preciso). Com placa AMD ou NVIDIA, a GPU é recomendada: primeiro instala o Vulkan SDK (o Windows pede permissão de administrador), depois **Ativar GPU** compila o `whisper.cpp` com Vulkan (~3 min, usa o Build Tools e o CMake). Placas NVIDIA no Windows também podem baixar o motor CUDA pronto. **Testar velocidade no meu PC** transcreve uma frase de exemplo com cada combinação instalada e sugere a melhor. Motor e modelo são escolhas separadas e ficam em `config.json`.
- **Voz · Claude falando:** o estado da chave do Fish Audio (a conferência consulta o saldo e não gera áudio).
- **Controle de tela:** o controle próprio (Windows) e o cua-driver.
- **Para compilar o Claudios:** Node.js, Rust, Build Tools e WebView2.

Nada é instalado sem clique: antes de cada instalação aparecem tamanho, licença, origem e se vai pedir administrador. O que o Claudios baixou (modelos e motores) tem **Remover** no menu ⋯ da linha. No Linux, o que precisa de `sudo` aparece como comando para copiar. A saída da última compilação com GPU fica em `%LOCALAPPDATA%\Claudios\logs\whisper-vulkan.log`.

Para ver o relatório deste PC pelo terminal: `cd src-tauri && cargo test --lib relatorio -- --ignored --nocapture`.

## Controle da máquina (cua-driver)

O Claudios usa o **[cua-driver](https://github.com/trycua/cua)**, da Cua, para os Claudes mexerem no computador: ver as janelas, abrir programas, clicar, rolar e digitar. Ele é gratuito e de código aberto (licença MIT), funciona no Windows e no Linux e, na maioria dos programas, age nas janelas sem tirar o seu mouse do lugar.

**Instalando.** Se o cua-driver não estiver instalado, a tela de Agentes mostra um aviso com o botão **Instalar**. Ele roda o instalador oficial (PowerShell no Windows, bash no Linux) sem ligar nada a mais: não inicia com o sistema, não se conecta a outros agentes (Claude Code, Codex, Cursor) e fica com as estatísticas de uso desligadas. O programa vai para `%LOCALAPPDATA%\Programs\Cua\cua-driver\bin` (no Linux, `~/.local/bin`). Para instalar na mão:

```bash
# Windows (PowerShell)
irm https://cua.ai/driver/install.ps1 -OutFile install.ps1
powershell -ExecutionPolicy Bypass -File install.ps1 -NoAutoStart -NoConnect
# Linux
curl -fsSL https://cua.ai/driver/install.sh | bash -s -- --no-connect --no-test
```

**Usando.** Na conversa de cada Claude há a chave **Liberar controle da máquina**, que vem desligada e vale na hora, sem reiniciar o Claude:

- **Desligada:** o Claude não usa mouse, teclado nem prints da tela. Se você pedir "abre o Spotify", ele resolve por outros meios, como comandos no terminal.
- **Ligada:** ele pode usar a tela. Olhar a tela não pede permissão; clicar e digitar seguem o modo do Claude (Perguntar antes, Automático...).

**O que aparece na tela.** Enquanto o Claude mexe, a janela em que ele está ganha uma borda azul e uma vinheta azul: forte nas beiradas e sumindo até o meio ficar limpo (os cliques passam por ela, e ela fica de fora dos prints que o Claude tira). O cursor animado do cua-driver mostra onde ele está agindo e leva o nome do Claude. Quando a resposta termina, o cursor, a borda e a vinheta somem.

**Como funciona por dentro.** Cada Claude recebe um servidor de ferramentas (MCP) chamado `computer`, que é o próprio executável do Claudios rodando com `--computer-mcp`. Ele repassa as ações para o `cua-driver mcp`, põe o nome do Claude na sessão, descobre qual janela está sendo usada para desenhar a marcação azul e respeita a chave da conversa. O código fica em `src-tauri/src/computer/`.

**Sem o cua-driver.** No Windows, o Claudios usa um controle próprio mais simples (print da tela, clique, teclado), que mexe no seu mouse de verdade. No Linux, sem o cua-driver, os Claudes não mexem na tela. Para forçar um executável específico do cua-driver, use a variável `CLAUDIOS_CUA_DRIVER` com o caminho, ou `CLAUDIOS_CUA_DRIVER=off` para não usar.

A borda e a vinheta azul por enquanto só existem no Windows. A extensão opcional `cua-perception` do cua-driver tem licença AGPL e por isso fica bloqueada no Claudios.

## Ajustes rápidos

- **Voz e emoção:** o modelo de voz e as regras de fala ficam em `src-tauri/src/infra/fish.rs` e `src/utils/voiceStyle.ts`.

## Como o código está organizado

```
src/            interface em React + TypeScript
  components/     atoms, molecules, organisms e templates (Atomic Design)
  pages/          Agentes, Conversa, Novo Claude, Personalidade, Voz...
  stores/         estado com Zustand
  services/       a única camada que conversa com o backend
src-tauri/      backend em Rust (Tauri)
  src/infra/      processo do Claude, leitura da saída, voz
  src/computer/   controle da máquina (ponte com o cua-driver, marcação azul)
  src/services/   gerenciador dos Claudes
  src/commands/   o que a interface pode chamar
```

Cada Claude é uma conversa própria com o `claude` rodando em segundo plano, e o app fala com ele pelo modo de streaming do Claude Code. Os processos ficam presos a um Job Object do Windows, então nenhum Claude sobra rodando escondido se o app fechar de forma inesperada. No Linux não existe essa proteção: os processos são encerrados quando o app fecha normalmente, mas podem sobrar se ele travar.

## Limitações conhecidas

- No Linux, só o Ubuntu 24.04 foi testado, e a voz (microfone) ainda não foi testada lá. O controle da máquina e a instalação do cua-driver ainda não foram testados no Linux.
- Alguns programas (terminais, por exemplo) não aceitam digitação em segundo plano; nesses o Claude traz a janela para frente por um instante.
- A cota de uso (5 horas e semanal) só atualiza quando algum Claude responde.
- O microfone foi testado com áudio simulado; vale ajustar a sensibilidade do silêncio se ele cortar suas frases.

Feito com carinho e bastante café ☕
