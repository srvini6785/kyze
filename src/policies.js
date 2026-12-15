// Minutas brasileiras. O texto aprovado passa a viver no banco, nunca é sobrescrito na inicialização.
export const drafts=[
['termos','Termos Gerais de Uso e Serviço','Geral',`O papel da Kyze
A Kyze aproxima quem precisa contratar (cliente) de quem publica e executa uma oferta (profissional). Anúncio é a descrição pública do trabalho. Pedido é o registro das condições escolhidas e do andamento. A Kyze mantém a interface, registra eventos, encaminha pagamentos à Stripe e oferece atendimento. Cada parte responde por suas próprias obrigações, inclusive as responsabilidades legais da intermediadora.
Conta e capacidade
Use dados autênticos, mantenha seu e-mail atualizado e guarde senha e código de recuperação em locais separados. A contratação exige capacidade civil para o ato. Menores de 18 anos devem observar a representação ou assistência legal exigível, salvo emancipação válida. Não use a identidade de outra pessoa. Se suspeitar de acesso indevido, encerre as outras sessões e procure o atendimento.
Acordo e execução
Confira oferta, preço total, revisões, prazo e direitos de uso antes de solicitar. O profissional analisa o pedido e aceita as condições financeiras. A execução começa após a confirmação de pagamento. O cliente fornece materiais autorizados e responde a dúvidas. O profissional entrega o combinado, informa impedimentos e corrige desconformidades. Registre mudanças de escopo no pedido antes de executá-las. Sem acordo prevalecem as condições registradas.
Valores e solução de problemas
O pagamento ocorre na Stripe. A parcela profissional considera os termos de recebimento aceitos. Consulte as políticas comercial, financeira e de cancelamento. Em caso de atraso, cobrança indevida ou falha use o atendimento ou abra disputa no pedido. Informe a solução desejada. A análise interna não impede o acesso aos órgãos de defesa do consumidor ou ao Judiciário.
Conteúdo, privacidade e integridade
Respeite direitos autorais, sigilo e escolhas sobre IA. Não pratique fraude, coação ou abuso. Podemos limitar acessos diante de risco, informar o motivo compatível com a investigação e receber recurso. Solicite o encerramento pela central de privacidade. Pedidos em curso e obrigações legais terão tratamento próprio.
Disponibilidade, versões e contatos
Manutenção e falhas externas podem afetar o acesso. Guarde o número do pedido e consulte os avisos na conta. Mudanças relevantes terão resumo, vigência e novo aceite quando necessário. Versões novas não alteram retroativamente um pedido. Aplicam-se as leis brasileiras e as garantias do consumidor, inclusive o foro legalmente competente. Use Atendimento para comunicações oficiais.`],
['profissional','Termos para profissionais','Contratações',`Antes de vender
Atue com independência na organização do trabalho e aceite apenas demandas para as quais possua capacidade e habilitação. Informe qualificações verdadeiras. A equipe pode pedir referência de verificação por canal adequado e solicitar correções. Aprovação de perfil e revisão de anúncio são etapas diferentes. Um rascunho ainda não recebe pedidos.
Oferta e entrega
Declare preço completo, prazo, pacote, formatos, revisões, pré-requisitos e limitações. Publique apenas imagens e portfólio autorizados. Responda ao cliente, valide os materiais e avise sobre atrasos. Registre a entrega e forneça as revisões combinadas. Falhas de qualidade não se resolvem pela mera contagem de revisões. Não terceirize dados ou envie material confidencial a uma IA sem autorização e fundamento adequado. Confira licenças e revise resultados.
Recebimento e conflitos
Configure o Stripe Connect. Confira a parcela sobre o líquido antes de aceitar. Impostos, processamento, reembolsos e contestações podem alterar a base de cálculo. O aceite não garante disponibilidade de saldo. Em disputa, apresente versões, orientações e comprovantes. Não simule vendas ou avaliações. Infrações podem suspender oferta ou perfil, com justificativa e possibilidade de revisão. Para encerrar sua atividade, resolva pendências e procure a central de privacidade.`],
['cliente','Condições de contratação para clientes','Contratações',`Antes do pedido
Confira profissional, escopo, pacote, licenças, formato, valor em reais, prazo e revisões. Descreva o objetivo, restrições de IA e sigilo. Forneça somente materiais autorizados. Corrija o briefing antes de enviar. A solicitação aguarda aceite do profissional. Pague apenas pelo checkout da contratação.
Execução e aprovação
O prazo conta da confirmação do pagamento. Responda às dúvidas na conversa. Solicite ajustes indicando a divergência e o arquivo afetado. Mudanças além do escopo exigem novo acordo. Verifique acesso e conteúdo antes de confirmar a entrega. Use o resultado nos limites licenciados. Avalie a experiência real, sem coagir o prestador.
Dificuldades
Cancele pelo pedido enquanto a ação estiver disponível. Para cobrança em curso, arrependimento ou reembolso, registre a solicitação no atendimento com o número do pedido. Em execução, envie evidências em uma disputa. Não retenha aprovações para obter trabalho adicional gratuito. Direitos legais continuam aplicáveis.`],
['privacidade','Privacidade e proteção de dados','Geral',`Conta e acesso
Usamos nome, e-mail, hash de senha quando aplicável, sessões e código de recuperação em forma de resumo criptográfico para cadastro e autenticação. Identificadores de conta externa vinculam o acesso social. Para integrantes da equipe, guardamos a chave pública da passkey e contador. O identificador de origem entra no controle de tentativas em forma de resumo. Não precisamos da localização precisa do dispositivo.
Prestação do serviço
Perfil público, imagens, habilidades, portfólio, região e idiomas são fornecidos pelo profissional. Clientes e prestadores geram favoritos, mensagens, anexos, pedidos, avaliações e chamados. Guardamos evidências, manifestações e histórico de decisões. Informações públicas podem aparecer nas buscas. Conversas ficam restritas às partes e ao acesso operacional justificado, por exemplo em uma disputa. Evite dados pessoais no conteúdo público.
Finalidades e fundamentos a validar
Cadastro, execução de pedidos e comunicação atendem ao contrato e às etapas pré-contratuais. Obrigações legais podem exigir registros fiscais e de acesso. Defesa de direitos pode exigir evidências. Prevenção a abusos por legítimo interesse exige avaliação de necessidade, impacto e salvaguardas. Preferências opcionais podem ser revogadas sem encerrar o serviço. Ciência desta política não autoriza usos independentes.
Fornecedores
A Stripe processa o checkout e o cadastro de recebimento. A Kyze registra identificadores, estados, valores, tributos retornados e repasses. Não digite cartão no chat. Na instalação Cloudflare, Workers executa a aplicação, Durable Objects armazena registros e R2 recebe mídia quando habilitado. Em servidor próprio o banco é SQLite. Google ou Apple participam quando escolhidos para autenticação. Antes de habilitar fornecedores no exterior, a operação deve confirmar destinos, contratos e mecanismo de transferência internacional.
Conservação e segurança
Controles de acesso, sessões com prazo, registros de ações e validação de arquivos reduzem riscos. O tempo de guarda depende da finalidade, das obrigações aplicáveis e de litígios identificados. Ao encerrar, separar registros necessários, eliminar ou anonimizar os demais e considerar o ciclo dos backups. Incidentes serão avaliados para contenção e comunicações cabíveis à ANPD e aos titulares.
Seus direitos
Em Minha conta, abra Privacidade para corrigir nome, consultar dados ou solicitar acesso, cópia, correção, portabilidade, oposição, informação sobre compartilhamento, revisão, bloqueio, anonimização ou eliminação. Poderemos confirmar a identidade. A resposta indicará medidas e razões de eventual limitação. É possível peticionar à ANPD. Consulte o histórico desta política para conhecer mudanças.`],
['cookies','Cookies e armazenamento local','Geral',`Essenciais
Os cookies kyze e kyze_staff mantêm a sessão de conta e a autorização temporária da equipe. Uma identificação temporária pode proteger o retorno do login social. Os controles de segurança funcionam mesmo sem preferências opcionais. Bloquear cookies de sessão impede acesso autenticado.
Preferências
O navegador pode guardar tema, navegação e último método de entrada. Histórico de pesquisa é opcional e pode ser apagado em Privacidade. Em computador compartilhado, saia da conta e limpe os dados locais. Desativar o histórico não afeta a busca.
Medição e anúncios
Esta versão não instala rastreadores de publicidade ou análise de terceiros na navegação. Confira as políticas do fornecedor ao abrir sites externos. Novas finalidades devem ser avaliadas antes da ativação.`],
['comunidade','Diretrizes da comunidade','Geral',`Convivência
Trate clientes, profissionais e equipe com respeito. São proibidos assédio, humilhação, intimidação, ameaça, discriminação, discurso de ódio, perseguição e exposição de dados. Discorde da entrega sem atacar a pessoa.
Integridade
Não pratique spam, fraude, falsa identidade, manipulação, chantagem ou extorsão. Denuncie de boa-fé, informando contexto e evidências pertinentes. Denúncias deliberadamente falsas ou repetitivas para silenciar alguém são abuso. A equipe considera gravidade e reincidência, de orientação a restrição, suspensão ou encerramento sujeito a revisão.`],
['proibidos','Serviços proibidos e restritos','Integridade',`Fraude e segurança
Não ofereça fraude financeira ou acadêmica, documentos ou evidências falsos, roubo de identidade, phishing, malware, invasão não autorizada, credenciais roubadas, comércio ilícito de dados ou manipulação de avaliações. Auditorias de segurança legítimas devem respeitar autorização e escopo documentados.
Direitos e proteção pessoal
São proibidos pirataria, infração autoral, serviços de exploração ou abuso, conteúdo sexual envolvendo menores, discriminação, ameaças, perseguição e violações de direitos fundamentais. Não redistribua material ilícito para denunciá-lo. Indique onde foi encontrado.
Atividades condicionadas
Atividades regulamentadas exigem habilitação quando prevista. Apresente prova adequada se solicitada. A moderação pode pedir esclarecimentos, recusar ou retirar o anúncio indicando a regra e a possibilidade de contestar.`],
['ia','Inteligência artificial','Integridade',`Escolha informada
Informe o uso relevante de IA, inclusive limitações e impacto sobre exclusividade, formatos e licenças. Respeite restrições do cliente registradas no pedido. Havendo incompatibilidade, esclareça antes de aceitar. Verifique os termos da ferramenta, os direitos sobre materiais e o resultado com revisão humana. A qualidade acordada continua exigível.
Identidade e dados
Não envie dados, estratégias ou conteúdo confidencial a fornecedores sem autorização adequada. Obtenha permissão para usar imagem, voz, marcas e identidade. São proibidos personificação indevida, deepfakes abusivos, conteúdo sintético enganoso e falsificação de evidências.`],
['autoral','Propriedade intelectual','Integridade',`Direitos sobre o resultado
A licença permite usos delimitados. Cessão patrimonial depende de ajuste expresso válido com objeto, prazo, território e modalidades definidos. Direitos morais e restrições de terceiros permanecem protegidos. Descreva se há arquivos editáveis, fontes e código-fonte. Identifique ferramentas, imagens, músicas, vídeos, marcas, bibliotecas, material preexistente e conteúdo de IA sujeitos a condições próprias.
Materiais e denúncias
Cada parte deve poder fornecer seus insumos. Portfólio não autoriza quebrar sigilo. Em Denúncias escolha Propriedade intelectual, identifique a obra, a oferta e sua legitimidade. A equipe pode pedir documentos, restringir provisoriamente o conteúdo e ouvir a defesa. Apresente contestação pela área de recursos ou pelo atendimento com a referência da decisão.`],
['comercial','Política comercial, comissões e taxas','Financeiro',`Preço e total
O profissional informa o preço em reais. O total exibido antes do pedido corresponde ao preço do serviço, incluindo o tratamento tributário configurado no checkout. Cupons, descontos e promoções só são aplicáveis quando expressamente refletidos no total. Divergências devem ser comunicadas antes do pagamento.
Cálculo
A parcela aceita pelo profissional incide sobre o líquido de processamento descontado o imposto informado pela Stripe. O repasse é arredondado para baixo em centavos. A diferença nessa base corresponde à parcela da plataforma. Consulte o percentual no pedido. Custos definitivos dependem da conciliação. Cada parte deve verificar obrigações fiscais próprias. Reembolsos e chargebacks exigem revisão financeira. Mudanças não substituem as condições já aceitas.`],
['pagamentos','Pagamentos, repasses e recebimentos','Financeiro',`Checkout
Utilize os métodos oferecidos na página segura da Stripe. O redirecionamento de volta à Kyze não confirma o pagamento. Confira o pedido. Em recusa, verifique o meio utilizado antes de tentar outra vez. Enquanto houver cobrança pendente, solicite conciliação antes de repetir.
Recebimento
É necessário um perfil aprovado e vínculo ativo no Stripe Connect. A análise de repasse exige conclusão há pelo menos sete dias, disponibilidade informada pela Stripe e ausência de bloqueios. Não se trata de promessa de crédito nessa data. Divergências, reembolsos, suspeitas ou chargebacks exigem análise. A equipe confere os registros e o pagamento antes de autorizar a operação. A Kyze atua como intermediadora de serviços.`],
['cancelamento','Cancelamentos e reembolsos','Contratações',`Antes de iniciar
Cancele a solicitação ou o pedido aguardando pagamento enquanto não houver checkout em aberto. Em cobrança aberta, duplicada, indevida ou com falha, informe o pedido ao atendimento. Não envie número completo do cartão.
Após pagamento
Em atraso, falta de entrega, defeito ou escopo descumprido, registre fatos, datas e solução pretendida. As partes podem propor correção ou cancelamento consensual. Avaliam-se também desistência, cancelamento administrativo e reembolso integral ou parcial conforme a lei e a parcela executada. O consumidor pode exercer o arrependimento legal nas hipóteses do art. 49 do CDC, em sete dias contados da assinatura ou do recebimento conforme o caso. Solicite pelo atendimento, inclusive se o botão de cancelar já não aparecer. A análise não restringe direitos legais.
Confirmação
A decisão e o processamento financeiro são etapas distintas. Acompanhe o retorno da Stripe e consulte o emissor sobre o crédito. Se o valor não corresponder ao decidido, solicite conciliação.`],
['disputa','Disputas e mediação','Contratações',`Abertura e contraditório
No pedido em execução, revisão ou entregue, descreva atraso, desacordo de escopo, qualidade ou problema de pagamento. Registre entregas, conversas pertinentes e evidências autorizadas. Ambas as partes podem se manifestar. O responsável verifica o escopo congelado, solicita complementos e considera solução consensual.
Resultado
A decisão deve indicar fatos, motivo, providências e eventual encaminhamento financeiro. Pode haver retomada do serviço ou análise de reembolso. Solicite revisão pelo atendimento com novas informações. O encerramento interno não impede outras vias legais de solução.`],
['fraude','Antifraude e integridade comercial','Financeiro',`Operações suspeitas
Não crie identidades fictícias ou contas para contornar medidas. Não manipule preços, reputação, métricas, promoções ou cupons. Vendas simuladas, compra de avaliações, abuso de cartão, chargeback fraudulento, automação abusiva, extorsão e fraude de pagamento são proibidos.
Análise
Limites de ações, vínculos entre pedido e avaliação e conferência do gateway ajudam na prevenção. Divergências podem exigir revisão humana. Um alerta isolado não justifica punição definitiva. Não envie códigos de acesso como prova.`],
['externo','Negociações fora da plataforma','Integridade',`Pagamentos
Não desvie pedidos iniciados na Kyze para evitar taxas, use links de cobrança enganosos ou pressione alguém a pagar por fora. A Kyze não consegue conciliar transferências que não passem pelo checkout da contratação.
Comunicação legítima
Reuniões externas e acesso a ferramentas necessárias ao projeto podem ser adequados. Preserve o registro das decisões relevantes na contratação. Relações independentes originadas fora da Kyze não são capturadas por esta regra. Denuncie solicitações suspeitas a partir da mensagem.`],
['avaliacoes','Avaliações e reputação','Integridade',`Quem pode avaliar
O cliente pode publicar uma avaliação por contratação paga e concluída. Comente a experiência concreta, respeitando a privacidade. Não compre avaliações, simule pedidos ou use ameaça, retaliação, ofensa ou exposição de informações para influenciar notas.
Contestação
Denuncie pelo identificador da avaliação e explique a regra violada. A equipe deve registrar o fundamento da decisão. Uma opinião negativa legítima não é motivo para remoção. Conteste pelo atendimento se houver erro.`],
['sigilo','Confidencialidade','Integridade',`Uso limitado
Restrinja documentos, estratégias, arquivos empresariais, código, dados pessoais e material inédito ao objetivo do projeto. Defina requisitos adicionais no pedido. A marcação de sigilo registra uma condição solicitada e não cria um acordo individualizado.
Acessos
Use permissões temporárias mínimas em ferramentas apropriadas. Não envie senhas, chaves ou códigos no chat. Revogue acessos ao finalizar e elimine cópias desnecessárias. Comunique exposição indevida ao atendimento.`],
['moderacao','Moderação, penalidades e recursos','Integridade',`Critérios
Gravidade, contexto, evidência, reincidência, risco e impacto orientam a medida. Cabem orientação, advertência, pedido de ajuste, recusa, retirada de conteúdo, restrição, suspensão temporária ou encerramento quando justificável. Medidas financeiras exigem fundamento e análise específica.
Revisão
A conta afetada pode consultar a medida e apresentar recurso em Privacidade e solicitações. Indique o erro e as evidências. A revisão cabe de preferência a outro responsável. Quando o acesso estiver suspenso, use o canal oficial disponível na central. A decisão registrada pode manter ou reverter a medida.`],
['conduta','Conduta da equipe','Interno',`Responsabilidade
Atue com imparcialidade e respeito. Declare conflitos e transfira a análise se houver interesse próprio. Consulte apenas os dados necessários ao setor. Nunca favoreça contas, compartilhe passkeys ou utilize permissões fora do atendimento designado.
Evidências
Registre decisões com regra e motivo. Não altere a trilha de auditoria. Em operação financeira valide estado, destinatário e conciliação. Leve divergências ao responsável antes de repetir. Reporte incidentes e abusos de autoridade.`],
['operacao','Segurança e operação','Interno',`Segurança da informação
Separe produção, homologação e desenvolvimento. Use HTTPS e dados sintéticos em testes. Verifique origem, identidade e permissões antes de compartilhar evidências.
Acesso e credenciais
Conceda o menor papel possível. Use passkey individual e guarde segredos no ambiente. Rotacione chaves comprometidas e remova o bootstrap depois do uso.
Retenção e descarte
Classifique finalidade e fundamento de cada registro. Revise pedidos de eliminação, separe obrigações fiscais, guarda de acesso e litígios específicos. Registre justificativa e data de nova revisão. Elimine cópias dispensáveis inclusive após recuperação de backup.
Backup e recuperação
Na VPS, verifique snapshots e chave age separadamente. Restaure em volume novo, confira integridade e reconcilie a Stripe. Em Durable Objects, confira a janela de recuperação disponível antes de migrar. Inventarie R2 separadamente. Teste a restauração sem substituir a origem.
Incidentes
Contenha o acesso, preserve evidências restritas, registre horário e impacto. Acione responsável por dados e assessoria para avaliar comunicação à ANPD e titulares dentro dos prazos aplicáveis. Corrija a causa e documente o encerramento.
Auditoria e desligamento
Revise operações sensíveis e falhas por identificador. Não grave segredos. Ao desligar membro, revogue papel, sessões, convites e acessos externos, transfira chamados e rotacione segredos compartilhados.`]
]
