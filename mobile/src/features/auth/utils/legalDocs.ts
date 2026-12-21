export type LegalDocKind = 'terms' | 'priv'

export interface LegalDocSection {
  heading: string
  body: string
}

export interface LegalDocContent {
  title: string
  updatedAt: string
  sections: readonly LegalDocSection[]
}

export const LEGAL_DOCS: Record<LegalDocKind, LegalDocContent> = {
  terms: {
    title: 'Termos de Uso',
    updatedAt: 'Atualizados em 21 de dezembro de 2026',
    sections: [
      {
        heading: '1. Aceitação e elegibilidade',
        body: 'Ao acessar ou usar o Vito, você concorda com estes Termos. O serviço é destinado a maiores de 13 anos (ou idade mínima legal em sua região, com autorização do responsável quando exigido).',
      },
      {
        heading: '2. Conta, segurança e uso adequado',
        body: 'Você é responsável pela segurança das suas credenciais, pelo conteúdo enviado e pelas ações aprovadas nas integrações. É proibido usar o Vito para spam, fraude ou violação de direitos de terceiros.',
      },
      {
        heading: '3. Inteligência artificial e limitações',
        body: 'As respostas são geradas por IA e podem conter imprecisões. Revise sempre datas, valores e decisões relevantes. O Vito não substitui aconselhamento financeiro, jurídico ou médico.',
      },
      {
        heading: '4. Integrações de terceiros',
        body: 'Google Calendar, Gmail, WhatsApp e outros apps opcionais dependem de serviços externos e só são ativados mediante sua autorização. Você pode desconectá-los a qualquer momento.',
      },
      {
        heading: '5. Planos, encerramento e contato',
        body: 'Planos pagos renovam conforme as regras da loja e podem ser cancelados a qualquer momento. Você pode excluir sua conta no app. Dúvidas: vito.assistant.notify@gmail.com.',
      },
    ],
  },
  priv: {
    title: 'Política de Privacidade',
    updatedAt: 'Atualizada em 21 de dezembro de 2026',
    sections: [
      {
        heading: '1. Dados que coletamos',
        body: 'Cadastro (nome, e-mail, telefone opcional), conteúdo criado no app (eventos, tarefas, memórias, finanças, conversas), preferências (tema, aparência do mascote, @alias do WhatsApp) e dados das integrações conectadas.',
      },
      {
        heading: '2. Finalidade e base legal (LGPD)',
        body: 'Operamos o serviço, sincronizamos suas preferências e protegemos sua conta conforme a LGPD (Lei nº 13.709/2018). Não vendemos seus dados nem os usamos para publicidade direcionada.',
      },
      {
        heading: '3. Provedores de IA',
        body: 'Com seu consentimento, enviamos apenas o conteúdo necessário aos provedores de IA configurados para gerar respostas. Senhas e tokens OAuth não são expostos em prompts nem em exportações.',
      },
      {
        heading: '4. Segurança, retenção e exclusão',
        body: 'Usamos autenticação, comunicação criptografada (HTTPS/TLS) e segregação por usuário. Ao excluir a conta em Perfil › Privacidade e dados, os dados são removidos em até 30 dias.',
      },
      {
        heading: '5. Seus direitos (Art. 18 da LGPD)',
        body: 'Acesse, corrija, exporte seus dados em JSON ou exclua sua conta pelo app ou pelo e-mail vito.assistant.notify@gmail.com.',
      },
    ],
  },
}
