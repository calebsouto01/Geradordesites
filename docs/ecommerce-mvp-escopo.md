# Plataforma de vendas e gestão da fábrica: documento de escopo do MVP

Versão 1.0 · Documento de referência para a construção. Todas as decisões abaixo vêm das conversas de planejamento com o cliente. O que ainda está em aberto está marcado na seção 12.

---

## 1. Finalidade

Criar um ambiente único em que a fábrica:

1. vende diretamente ao consumidor e às empresas, em loja virtual própria;
2. recebe e acompanha, no mesmo lugar, os pedidos feitos em outros canais (Nuvemshop, Mercado Pago e demais marketplaces);
3. define frete grátis e promoções de acordo com a localização do cliente, por meio de um mapa.

A meta de médio prazo é que a fábrica deixe de depender das plataformas atuais e passe a operar pelo sistema próprio, mantendo as integrações.

## 2. Princípios que orientam toda decisão

- **MVP enxuto e pronto para crescer.** A primeira versão entrega o essencial, mas sem obrigar a refazer a base depois.
- **Qualquer volume de vendas.** Não há estimativa de pedidos. O sistema deve funcionar tanto com poucos quanto com muitos, sem troca de estrutura.
- **Poucos usuários, com funções definidas.** Haverá um administrador, que cadastra os demais usuários e define o que cada um pode ver e fazer.
- **Um único lugar para tudo.** Pedidos, estoque, clientes e entregas ficam centralizados, qualquer que seja o canal de origem.
- **Aprender com o uso.** As perguntas em aberto serão respondidas pelos testes reais do MVP.
- **Uma conexão por vez.** Cada integração é concluída e validada antes de iniciar a seguinte.

## 3. Quem usa o sistema

| Perfil | O que faz |
|---|---|
| **Administrador** | Vê tudo, cadastra usuários, define permissões, configura o mapa e as regras comerciais. |
| **Vendas** | Atende pedidos sob encomenda, aprova clientes empresa, envia propostas. |
| **Expedição** | Separa, despacha e informa o rastreio dos pedidos. |
| **Financeiro** | Confere pagamentos, acompanha notas fiscais e relatórios. |
| **Cliente (pessoa física)** | Compra na loja própria e acompanha os pedidos. |
| **Cliente empresa (CNPJ)** | Compra com condições especiais, após aprovação do cadastro. |

Os perfis internos podem ser ajustados e novos podem ser criados depois.

## 4. O que o MVP entrega

### 4.1 Loja própria
- Catálogo de produtos com fotos, descrição, variações (tamanho, cor, modelo) e preço.
- Carrinho e finalização da compra.
- Pagamento por cartão, Pix e boleto.
- Cálculo de frete e de promoções já no carrinho, conforme o endereço informado.
- Área do cliente: dados, endereços, histórico e acompanhamento de pedidos.

### 4.2 Clientes: pessoa física e empresa
- Cadastro de pessoa física, imediato.
- Cadastro de empresa (CNPJ), com aprovação pela fábrica.
- Depois de aprovada, a empresa enxerga ofertas e preços especiais.
- Condições como pedido mínimo e prazo de pagamento podem ser definidas depois, conforme a necessidade.

### 4.3 Pedido sob encomenda
Para produtos que não são de pronta entrega:
1. O cliente descreve o que precisa (medidas, quantidades, observações) e pode anexar arquivos ou imagens.
2. Um vendedor é avisado.
3. O vendedor monta e envia a proposta, com valor e prazo.
4. O cliente aprova e paga.
5. O pedido segue o caminho normal de produção e entrega.

O fechamento é sempre feito por uma pessoa.

### 4.4 Central de pedidos
- Lista única de todos os pedidos, com a origem identificada: loja própria, Nuvemshop, Mercado Pago ou outro canal.
- Etapas padronizadas: recebido, pago, em preparação, enviado, entregue, cancelado.
- Registro de ocorrências: troca, devolução, atraso.
- Avisos automáticos ao cliente a cada mudança de etapa.

### 4.5 Produtos e estoque
- Cadastro único de produtos, que alimenta a loja própria e os canais externos.
- Controle de quantidade: quando um item acaba, deixa de ser vendido em todos os canais.
- Alerta de estoque baixo.

### 4.6 Conexão com canais externos
- **Preparação para os principais marketplaces.** A estrutura nasce pronta para receber vários canais, sem refazer nada a cada novo.
- **Primeiros canais:** Nuvemshop e Mercado Pago.
- **Recebimento:** cada venda feita fora aparece sozinha na central de pedidos.
- **Retorno:** quando o pedido avança na central, a nova situação é refletida no canal de origem.
- **Pagamentos:** o sistema confere se o valor recebido corresponde ao pedido.
- **Demais marketplaces:** entram em sequência, um por vez, após o MVP validado.

### 4.7 Migração para o sistema próprio
Todas as vendas passam a ser feitas e geridas no sistema próprio, com as integrações mantidas. Ordem de migração:
1. Produtos e fotos.
2. Clientes.
3. Histórico de pedidos.

Durante a transição, a Nuvemshop segue ativa e conectada. Só será encerrada quando a loja própria estiver validada, para não haver perda de vendas.

### 4.8 Envio e frete
- **Correios:** cálculo de frete online, com preparação para a tarifa negociada, caso a fábrica tenha contrato.
- **Transportadoras:** valores por tabela, por região e peso.
- **Entrega própria:** para as regiões que a fábrica atende com seus próprios meios.
- O cliente escolhe a opção que melhor lhe atende. As opções disponíveis variam por região, conforme o mapa.

### 4.9 Nota fiscal
- Conexão com um serviço operador de notas fiscais.
- Ao confirmar o pagamento, a nota é emitida e enviada ao cliente, sem trabalho manual.
- As regras fiscais serão validadas pelo contador da fábrica.

### 4.10 Mapa de frete e promoções (diferencial do projeto)
Ferramenta visual para o administrador, sem necessidade de conhecimento técnico.

- Mapa do Brasil, com aproximação até cidades e bairros.
- O administrador marca áreas diretamente no mapa, por:
  - estado;
  - cidade;
  - faixa de CEP;
  - raio de distância a partir da fábrica.
- Para cada área, define:
  - frete grátis, a partir de determinado valor de compra;
  - frete com valor fixo ou reduzido;
  - desconto ou promoção específica (exemplo: "10% para a cidade X neste mês");
  - quais formas de envio estão disponíveis;
  - período de validade da regra.
- Quando o cliente informa o endereço, o sistema identifica a área e aplica a regra automaticamente.
- Antes de ativar uma regra, o sistema mostra uma estimativa do custo que ela representa para a fábrica.
- O mapa também mostra onde estão os clientes e onde mais se vende.

**Regra de prioridade:** quando duas regras valem ao mesmo tempo, vence a mais específica (bairro vence cidade, cidade vence estado). Se houver empate, vence a mais vantajosa para o cliente. Essa regra será confirmada com o cliente.

### 4.11 Painel do gestor
- Vendas do dia, da semana e do mês, separadas por canal.
- Pedidos aguardando ação.
- Produtos com estoque baixo.
- Regiões que mais compram.
- Resultado das promoções ativas.

## 5. Caminho de um pedido, do início ao fim

1. O cliente compra na loja própria, na Nuvemshop ou em outro canal.
2. O pedido chega à central, com a origem identificada.
3. O pagamento é confirmado.
4. O estoque é reservado automaticamente.
5. A nota fiscal é emitida.
6. A fábrica separa (ou produz) e despacha, e informa o rastreio.
7. O cliente é avisado, e a situação é atualizada também no canal de origem.
8. A venda entra nos relatórios.

## 6. Fora do MVP

- Relatórios avançados e comparativo de lucro por canal.
- Programa de fidelidade e cupons elaborados.
- Marketplaces além dos principais.
- Aplicativo para celular.
- Controle detalhado da produção dentro da fábrica.

## 7. Ordem sugerida de construção

| Etapa | Entrega | Resultado visível |
|---|---|---|
| **1. Base** | Usuários e permissões, produtos, estoque, painel inicial | A equipe cadastra produtos e vê o painel |
| **2. Central de pedidos** | Lista única, etapas, ocorrências, avisos | A equipe cria e acompanha pedidos de teste |
| **3. Loja própria** | Catálogo, carrinho, pagamento, área do cliente, clientes CNPJ | Primeira compra real na loja |
| **4. Mapa** | Regiões, frete grátis, promoções, prioridades | Frete e preço mudam conforme o endereço |
| **5. Envio** | Correios online, transportadoras, entrega própria | Frete real calculado no carrinho |
| **6. Sob encomenda** | Solicitação, proposta, aprovação | Vendedor fecha um pedido de ponta a ponta |
| **7. Nota fiscal** | Conexão com o operador escolhido | Nota emitida automaticamente |
| **8. Canais externos** | Nuvemshop e Mercado Pago, depois os demais | Pedidos externos chegam à central |
| **9. Migração** | Produtos, clientes e histórico | Operação concentrada no sistema próprio |

A etapa do mapa (4) pode subir na fila, se o cliente quiser ver cedo o diferencial do projeto.

## 8. Roteiro de testes do MVP

1. **Teste interno:** a equipe cadastra produtos e faz pedidos de teste.
2. **Teste controlado:** um grupo pequeno de clientes reais, incluindo uma empresa com CNPJ.
3. **Teste dos canais:** conferir se pedidos da Nuvemshop e do Mercado Pago chegam corretos à central.
4. **Teste do mapa:** criar regras reais de frete e promoção e verificar se o valor certo é aplicado em cada região.
5. **Teste do sob encomenda:** um pedido completo, da solicitação à entrega.
6. **Avaliação final:** medir volume, número de usuários e uso do mapa, para responder às perguntas em aberto.

## 9. Pontos de atenção

- **Estoque em vários canais:** é o ponto mais sensível. Vender um item que acabou gera prejuízo e desgaste com o cliente.
- **Regras sobrepostas:** é preciso definir com clareza qual vale quando há mais de uma (ver 4.10).
- **Custo do frete grátis:** deve ser visível antes de ativar cada regra.
- **Taxas de cada canal:** variam, e o lucro real por canal só aparece se elas forem registradas.
- **Permissões dos canais:** Nuvemshop, Mercado Pago e Correios têm regras próprias de autorização, e o cliente precisa autorizar cada conexão.
- **Qualidade dos cadastros atuais:** produtos mal descritos nas plataformas de origem exigem limpeza antes da migração.
- **Proteção de dados:** os dados de clientes seguem a Lei Geral de Proteção de Dados, com política de privacidade e termos publicados.
- **Custos recorrentes:** operador de notas, meios de pagamento e hospedagem têm mensalidades ou taxas, a levantar com o cliente.

## 10. Critérios para considerar o MVP pronto

- Um cliente consegue comprar na loja própria, pagar e acompanhar o pedido.
- Uma empresa com CNPJ é aprovada e vê condições especiais.
- Um pedido sob encomenda é fechado por um vendedor.
- Um pedido da Nuvemshop aparece sozinho na central e tem a situação devolvida ao canal.
- O frete dos Correios é calculado no carrinho.
- Uma regra de frete grátis desenhada no mapa vale para quem mora na área marcada e não vale para quem mora fora.
- A nota fiscal é emitida sem trabalho manual.
- Cada usuário vê somente o que o seu perfil permite.

## 11. Decisões já tomadas

| Tema | Decisão |
|---|---|
| Definição de itens em aberto | Resolvidos com o MVP e os testes |
| Marketplaces | Estrutura pronta para os principais |
| Encomendas | Incluídas, com fechamento por vendedor humano |
| Volume | Sistema apto a qualquer volume |
| Envio | Correios (cálculo online), transportadoras e entrega própria |
| Frete e promoção | Por estado, cidade, bairro e distância |
| Clientes empresa | Cadastro CNPJ e ofertas especiais |
| Usuários | Poucos, com funções específicas e cadastro pelo administrador |
| Plataformas atuais | Migrar tudo para o sistema próprio, mantendo integrações |
| Nota fiscal | Integrar um operador de notas |

## 12. Pendências com o cliente

1. Qual operador de notas fiscais o contador já usa ou prefere?
2. Quais marketplaces são prioritários, em ordem, além de Nuvemshop e Mercado Pago?
3. Quais produtos entram primeiro: todos ou uma linha?
4. A fábrica tem contrato com os Correios (tarifa negociada)?
5. Qual regra de desempate entre promoções o cliente prefere? (ver 4.10)
6. Quais formas de pagamento serão aceitas, e quem será o provedor principal?
7. Como será a política de trocas e devoluções?
8. O domínio e a marca da loja própria: já existem?
