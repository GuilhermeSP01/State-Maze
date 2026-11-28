# Editor de fases

Na raiz do monorepo, instale as dependências com `npm ci`. Depois execute estes comandos em terminais separados:

```sh
npm run server --workspace=@state-maze/stage-editor
npm run dev --workspace=@state-maze/stage-editor
```

Abra [o editor local](http://127.0.0.1:5174). O Vite encaminha as requisições de `/api/editor` ao serviço local na porta 4317.

Use **Nova fase** para começar ou selecione uma fase publicada ou um rascunho. Na grade, escolha uma peça da paleta e clique na célula que deseja editar. Use **Posição inicial** para marcar um piso como ponto de partida. O redimensionamento aceita de 1 a 100 linhas e colunas.

Você pode salvar rascunhos incompletos e testar uma grade válida antes de escolher o mundo e o número. A publicação exige esses dados e atualiza a versão jogável no próximo build e deploy.
