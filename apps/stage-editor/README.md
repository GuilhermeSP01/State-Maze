# Editor de fases

Na raiz do monorepo, instale as dependências com `npm ci`. Depois execute estes comandos em terminais separados:

```sh
npm run server --workspace=@state-maze/stage-editor
npm run dev --workspace=@state-maze/stage-editor
```

Abra [o editor local](http://127.0.0.1:5174). O Vite encaminha as requisições de `/api/editor` ao serviço local na porta 4317.

Use **Nova fase** para começar ou selecione uma fase publicada ou um rascunho. Na grade, escolha uma peça da paleta e clique na célula que deseja editar. Use **Posição inicial** para marcar um piso como ponto de partida. O redimensionamento aceita de 1 a 100 linhas e colunas.

Você pode salvar rascunhos incompletos e testar uma grade válida antes de escolher o mundo e o número. A publicação exige esses dados e atualiza a versão jogável no próximo build e deploy.

Uma fase pode conter várias telas de tamanhos diferentes. Para conectar duas telas, coloque uma saída na borda e aponte a seta para fora. Escolha a tela de destino e um piso comum ou neutro na borda oposta. Adicione outra saída para criar um caminho de volta. O teste preserva os pisos visitados e o estado das portas ao mudar de tela.

Use **Novo mundo** em **Dados da fase** para criar um mundo. Informe o título em inglês e, se desejar, em português do Brasil. **Gerar fase** abre um novo mapa editável cuja solução foi verificada pelas regras do jogo.

Em **Testar fase**, use o modo manual para jogar com as setas do teclado ou com os botões de direção. Cada deslizamento válido conta como um movimento. No modo automático, **Buscar solução** calcula o mínimo exato e lista até oito alternativas de reprodução, incluindo a solução mais curta. A busca pode ser cancelada. Se atingir seus limites, o painel informa o que foi possível comprovar.

O serviço grava rascunhos locais em `server/drafts/` (ignorados pelo Git) e fases publicadas em `packages/stages/maps/`, na raiz do monorepo.

Para verificar o editor:

```sh
npm run test --workspace=@state-maze/stage-editor
npm run build --workspace=@state-maze/stage-editor
```
