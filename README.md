# Claudios 🤖

O Claudios é um programa de desktop para você abrir vários Claude Code ao mesmo tempo, cada um na sua pasta, e conversar com todos num lugar só. Pense num quadro com até quatro bonequinhos, cada um trabalhando num projeto diferente, enquanto você acompanha, responde e dá ordens para um ou para todos de uma vez.

Ele é leve (feito com Tauri, Rust e React), tem cara de app de Mac e roda no Windows como um executável único.

## O que ele faz

- **Vários Claudes ao mesmo tempo.** Cada um tem nome, cor, acessório, pasta de trabalho e um modo de permissão: Planejar, Perguntar antes, Automático ou Só leitura.
- **Quadro e conversa.** No quadro você vê o que cada Claude está fazendo. Na conversa, você acompanha as respostas, as ferramentas usadas e responde aos pedidos de permissão.
- **Orquestração.** Mande uma mensagem para todos ou só para um. O botão Pausar interrompe o que o Claude está fazendo naquele momento, sem fechá-lo.
- **Personalidade.** Carregue um arquivo `.md` que diz ao Claude quem ele é e como deve trabalhar, por exemplo "especialista em backend com Java".
- **Uso e contexto.** Barras mostram o uso da sua cota (janela de 5 horas e semanal) e quanto do contexto cada Claude já gastou.
- **Falar em vez de digitar.** O microfone grava, entende quando você para de falar, transcreve no seu próprio computador e envia a mensagem.
- **Resposta por voz.** Se você ligar, o Claude responde em voz alta, com emoção, usando o Fish Audio. Uma janela de conversa por voz abre quando o áudio vai sair.
- **Tema claro e escuro**, animações e um boneco que reage ao que o Claude está fazendo.

Quando você fecha o app, todos os Claudes são encerrados e nada fica salvo. É de propósito.

## Antes de começar

Por enquanto o Claudios roda só no Windows 10 ou 11. Você vai precisar de:

- **Claude Code** instalado e com login feito. O app procura o programa em `C:\Users\<você>\.local\bin\claude.exe`.
- **Node.js** 18 ou mais novo.
- **Rust** (instale pelo [rustup](https://rustup.rs)).
- **Build Tools do Visual Studio** com o componente "Desenvolvimento para desktop com C++". O Rust no Windows precisa dele para compilar.
- **WebView2**, que já vem no Windows 11 e na maioria dos Windows 10 atualizados.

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

## Gerando o executável 📦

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

## Configurando a voz

A voz é opcional e funciona em duas partes.

**Falar com o Claude (microfone).** Nada para configurar. Na primeira vez que você clicar no microfone, o app pergunta se pode baixar o modelo de voz (cerca de 200 MB, uma vez só). Depois disso tudo roda no seu computador, sem custo e sem mandar o áudio para a internet. Ele fica em `%LOCALAPPDATA%\Claudios\whisper`.

**O Claude falando com você.** Abra a conversa de um Claude, ligue **Responder por voz** no painel Voz e cole a chave do [Fish Audio](https://fish.audio). A chave fica salva só no seu computador, em `%LOCALAPPDATA%\Claudios\config.json`. Cada fala gasta um pouco de crédito do Fish Audio, por isso o app lê só um resumo curto.

**Onde fica a chave e quem consegue usá-la.** A chave nunca vai para o código nem para o Git. Ela é gravada num arquivo da sua conta do Windows (`%LOCALAPPDATA%\Claudios\config.json`, que normalmente é `C:\Users\<você>\AppData\Local\Claudios\config.json`). Isso significa:

- Quem abrir o Claudios na **sua conta do Windows** usa a sua chave (e gasta o seu crédito).
- Quem usar o computador com **outra conta do Windows** não vê a sua chave e precisa colar a própria no painel Voz.
- Quem baixar o projeto do GitHub ou instalar o app em outro computador também precisa colar a própria chave. Ela não vem junto.
- Para apagar a chave, use **Trocar chave** com o campo vazio ou delete o `config.json`.

Se o seu Windows estiver numa Área de Trabalho Remota (RDP), lembre de ativar a gravação de áudio local nas opções da conexão, senão o microfone não aparece.

## Ajustes rápidos

- **Quantos Claudes ao mesmo tempo:** `MAX_AGENTS` em `src-tauri/src/config.rs` (hoje são 4). A tela se adapta ao número.
- **Voz e emoção:** o modelo de voz e as regras de fala ficam em `src-tauri/src/infra/fish.rs` e `src/utils/voiceStyle.ts`.

## Como o código está organizado

```
src/            interface em React + TypeScript
  components/     atoms, molecules, organisms e templates (Atomic Design)
  pages/          Quadro, Conversa, Novo Claude, Personalidade, Voz...
  stores/         estado com Zustand
  services/       a única camada que conversa com o backend
src-tauri/      backend em Rust (Tauri)
  src/infra/      processo do Claude, leitura da saída, voz
  src/services/   gerenciador dos Claudes
  src/commands/   o que a interface pode chamar
```

Cada Claude é uma conversa própria com o `claude` rodando em segundo plano, e o app fala com ele pelo modo de streaming do Claude Code. Os processos ficam presos a um Job Object do Windows, então nenhum Claude sobra rodando escondido se o app fechar de forma inesperada.

## Limitações conhecidas

- Só Windows por enquanto.
- A resposta do Claude aparece por bloco, não letra por letra.
- Anexar arquivos e notificações do sistema ainda não existem.

Feito com carinho e bastante café ☕
