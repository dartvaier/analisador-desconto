# Analisador de Desconto

Site estático para analisar PDFs de "Relatório De Conexões Detalhado" do IXC Provedor.

## Fórmula

`desconto = valor mensal x tempo sem conexão / base escolhida`

A base padrão é o mês do início do relatório. Também é possível usar somente o período analisado.

O PDF é lido no próprio navegador e não é enviado para servidor.

## Publicar no GitHub Pages

1. Crie um repositório no GitHub.
2. Envie os arquivos desta pasta para a raiz do repositório.
3. No GitHub, abra **Settings > Pages**.
4. Em **Build and deployment**, selecione **Deploy from a branch**.
5. Escolha a branch `main` e a pasta `/root`.

O app roda no navegador e usa PDF.js via CDN para ler o PDF localmente.
