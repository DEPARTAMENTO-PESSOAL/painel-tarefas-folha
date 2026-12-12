[README.md](https://github.com/user-attachments/files/36267154/README.md)
# Fechamento da Folha — Planner da Equipe

Site com **Painel**, **uma aba por servidor** (checklist com status, datas e observações), **Pendências de distribuição** e **Administração**. Baseado na planilha `Planner_Fechamento_Folha_Pagamento.xlsx`.

- **Administrador** (Rennan): faz login, cria/edita/exclui atribuições, define prazos, abre novo mês, gerencia equipe e acessos.
- **Servidores** (Daynister, Eliane, Lidy, Lilian, Julia): fazem login, veem o painel e todas as abas (somente leitura nas dos colegas) e atualizam **somente as suas próprias** atribuições (tick de concluído, status, datas, observações).

> O GitHub Pages hospeda só páginas estáticas. Por isso login e dados compartilhados usam o **Firebase** (gratuito, plano Spark). A segurança é garantida pelas regras do arquivo `firestore.rules`.

## Testar agora (sem configurar nada)
Abra `index.html` por um servidor local (`python3 -m http.server`) ou publique no GitHub Pages. Enquanto `js/config.js` estiver vazio, roda em **modo demonstração**: senha `1234`, dados só no seu navegador.

## Colocar em uso real

### 1. Criar o projeto Firebase
1. Acesse https://console.firebase.google.com → **Adicionar projeto**.
2. **Build → Authentication → Começar → E-mail/senha → Ativar**.
3. **Build → Firestore Database → Criar banco de dados** (modo produção, região `southamerica-east1`).
4. Aba **Regras**: cole o conteúdo de `firestore.rules` e **Publicar**.
5. **Configurações do projeto (engrenagem) → Seus apps → `</>` Web** → registre o app e copie o objeto `firebaseConfig` para `js/config.js`.
6. **Authentication → Configurações → Domínios autorizados** → adicione `SEU-USUARIO.github.io`.

### 2. Criar o primeiro administrador (Rennan)
1. **Authentication → Usuários → Adicionar usuário**: e-mail e senha do Rennan. Copie o **UID**.
2. **Firestore → Iniciar coleção** `usuarios` → ID do documento = o UID copiado, campos:
   - `nome` (string): `Rennan`
   - `email` (string): o e-mail dele
   - `perfil` (string): `admin`

### 3. Publicar no GitHub Pages
1. Crie um repositório no GitHub e envie todos os arquivos desta pasta.
2. **Settings → Pages → Branch: `main` / pasta `/ (root)` → Save**.
3. Em alguns minutos o site abre em `https://SEU-USUARIO.github.io/NOME-DO-REPOSITORIO/`.

> As chaves em `config.js` não são segredo; quem protege os dados são as regras do Firestore. Mesmo assim, use repositório privado se preferir (Pages privado exige plano pago).

### 4. Primeiro acesso
1. Entre como Rennan → no Painel clique em **Carregar atribuições da planilha** (cria as 50 atribuições e os 6 pontos de atenção).
2. **Administração → Contas de acesso → Criar novo acesso** para cada servidor (e-mail + senha inicial). O nome deve ser igual ao da equipe.
3. Cada servidor entra com seu e-mail e vê a aba marcada "(você)".

## Uso mensal
- **Administração → Abrir novo mês**: copia as atribuições do mês atual com tudo zerado.
- Prazos: o administrador define em cada atribuição (✏️ ou detalhes ▼). Atrasados aparecem em vermelho e no painel.
- Atividade com mais de um responsável (ex.: G27, G16): marque vários na criação; cada pessoa tem o seu tick, como na planilha.
- **Pendências**: use "Atribuir…" para transformar um ponto de atenção (G01, G03, G11, G24, G25, S04) em atribuição e marque como *Resolvido*.

## Estrutura
```
index.html          página única
css/style.css       visual
js/app.js           telas e lógica
js/model.js         regras (status, % concluído, datas)
js/seed.js          dados extraídos da planilha
js/config.js        chaves do Firebase
js/store-firebase.js / store-local.js   banco real / demonstração
firestore.rules     regras de segurança
```
Observações: o nome do servidor liga conta ↔ atribuições (não renomeie depois de criadas). Remover um acesso apaga o perfil; para apagar o login em si, use Authentication no Firebase.
