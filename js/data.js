// Curated PMP Starter Bank (ECO 2021+ Domains: People 42%, Process 50%, Business Environment 8%)

export const DOMAINS = {
  People: {
    id: 'People',
    weight: 42,
    color: 'badge-people',
    summary: 'Lead teams, manage conflict, support virtual teams, mentor stakeholders, and build collaborative agile/hybrid environments.'
  },
  Process: {
    id: 'Process',
    weight: 50,
    color: 'badge-process',
    summary: 'Execute projects with the right methodology (predictive, agile, hybrid), manage scope, schedule, budget, quality, risk, procurement, and change.'
  },
  Business: {
    id: 'Business',
    weight: 8,
    color: 'badge-business',
    label: 'Business Environment',
    summary: 'Ensure compliance, evaluate and deliver project benefits/value, track external business changes, and support organizational change.'
  }
};

export const STARTER_QUESTIONS = [
  {
    id: 'q-p1',
    domain: 'People',
    topic: 'Conflict Management',
    stem: 'Two senior engineers on your hybrid project strongly disagree on the architecture for a core API, stalling sprint progress for two days. As the project manager, what should you do FIRST?',
    options: [
      'Escalate the technical disagreement immediately to the engineering VP to decide.',
      'Facilitate a private discussion with both engineers to understand the root cause and guide them toward a collaborative solution.',
      'Side with the more senior engineer so the sprint can stay on schedule.',
      'Remove one engineer from the sprint and assign the task to a contractor.'
    ],
    answer: 1,
    explanation: 'Servant leaders address conflict constructively and collaboratively. Meeting with both parties to uncover the underlying interests (Collaborate/Problem-Solve) produces a sustainable win-win outcome without prematurely escalating or imposing a decision.'
  },
  {
    id: 'q-p2',
    domain: 'People',
    topic: 'Agile Coaching',
    stem: 'During a retrospective, your agile team admits they consistently miss sprint commitments because stories are too large and unclear. What is the best action for the project manager?',
    options: [
      'Require the team to work overtime during the next two sprints.',
      'Coach the product owner and team to refine and break down backlog items earlier during backlog refinement.',
      'Take over story estimation personally to make sure estimates are realistic.',
      'Report the missed velocity to the steering committee as a performance issue.'
    ],
    answer: 1,
    explanation: 'In agile, backlog refinement (grooming) ensures stories meet the Definition of Ready before entering a sprint. Coaching the team and product owner empowers continuous improvement rather than command-and-control.'
  },
  {
    id: 'q-p3',
    domain: 'People',
    topic: 'Virtual Teams',
    stem: 'Your distributed team spans three time zones. Several remote members rarely speak up during daily stand-ups and feel disconnected from decisions. What should you do?',
    options: [
      'Make daily stand-ups optional for members outside headquarters.',
      'Establish a team charter with inclusive communication norms, rotate meeting times, and encourage asynchronous collaboration tools.',
      'Ask the functional manager to replace the quiet team members.',
      'Record meetings and stop inviting remote members live.'
    ],
    answer: 1,
    explanation: 'A co-created team charter establishes working agreements, psychological safety, rotating schedules, and async channels so distributed team members have equal voice.'
  },
  {
    id: 'q-p4',
    domain: 'People',
    topic: 'Stakeholder Engagement',
    stem: 'A key department head has been resistant to your new ERP rollout because they fear losing control over their team’s reporting workflows. How should you engage them?',
    options: [
      'Limit their access to project status meetings so they cannot slow approvals.',
      'Meet one-on-one to understand their concerns, demonstrate how the new reporting supports their goals, and involve them in UAT.',
      'Ask the project sponsor to mandate their compliance in writing.',
      'Wait until go-live and provide them standard end-user training.'
    ],
    answer: 1,
    explanation: 'Resistant stakeholders need targeted, empathetic engagement. Understanding their concerns early and involving them directly in design/UAT shifts them from resistant to supportive.'
  },
  {
    id: 'q-p5',
    domain: 'People',
    topic: 'Servant Leadership',
    stem: 'A team member comes to you saying a third-party security team has not delivered credentials needed to complete a critical task. What should you do?',
    options: [
      'Tell the team member to keep emailing the security team until it is done.',
      'Work to remove the impediment directly by coordinating with the security team lead while updating the risk/impediment log.',
      'Move the task to the next phase without notifying stakeholders.',
      'Reassign the team member to documentation until the credentials arrive.'
    ],
    answer: 1,
    explanation: 'Removing blockers and impediments is a core responsibility of a servant leader and project manager so the team can remain focused and productive.'
  },
  {
    id: 'q-p6',
    domain: 'People',
    topic: 'Emotional Intelligence',
    stem: 'After a tough client demo, one developer visibly gets upset and blames QA in front of the stakeholder. What is the BEST immediate response?',
    options: [
      'Reprimand the developer immediately during the call to protect professionalism.',
      'Acknowledge the concern calmly, refocus the meeting on next steps, and hold a private 1-on-1 coaching conversation afterward.',
      'Cancel the project demo series until the developer apologizes publicly.',
      'Remove QA from future demos to avoid further conflict.'
    ],
    answer: 1,
    explanation: 'High emotional intelligence means keeping public meetings constructive and calm, then addressing interpersonal behavior privately ("praise in public, coach in private").'
  },
  {
    id: 'q-pr1',
    domain: 'Process',
    topic: 'Earned Value Management (EVM)',
    stem: 'Your project has EV = $400,000, AC = $500,000, and PV = $450,000. Which statement accurately describes the project’s status?',
    options: [
      'Under budget and ahead of schedule.',
      'Over budget and behind schedule.',
      'Under budget and behind schedule.',
      'Over budget and ahead of schedule.'
    ],
    answer: 1,
    explanation: 'CPI = EV / AC = 400k / 500k = 0.80 (< 1, over budget). SPI = EV / PV = 400k / 450k = 0.89 (< 1, behind schedule).'
  },
  {
    id: 'q-pr2',
    domain: 'Process',
    topic: 'Change Management',
    stem: 'On a predictive construction project, the client verbally asks an engineer to add an extra backup generator. The engineer asks you for approval. What should you do FIRST?',
    options: [
      'Tell the engineer to install it right away to keep the client happy.',
      'Log the request, assess its impact on scope, schedule, cost, and risk, and submit it through Perform Integrated Change Control.',
      'Reject the request because it was not in the original signed charter.',
      'Add the cost to management reserves without notifying the sponsor.'
    ],
    answer: 1,
    explanation: 'In predictive projects, all changes—especially verbal requests—must be documented, impact-analyzed, and approved through the formal Integrated Change Control process (CCB).'
  },
  {
    id: 'q-pr3',
    domain: 'Process',
    topic: 'Risk Management',
    stem: 'A newly identified regulatory risk has a high probability of delaying vendor delivery by six weeks. You decide to sign a secondary supplier contract now as a backup. Which risk response strategy is this?',
    options: [
      'Avoid',
      'Mitigate',
      'Accept',
      'Escalate'
    ],
    answer: 1,
    explanation: 'Mitigation reduces the probability and/or impact of a risk to an acceptable threshold. Contracting a secondary supplier reduces the schedule impact if the primary vendor is delayed.'
  },
  {
    id: 'q-pr4',
    domain: 'Process',
    topic: 'Critical Path Method',
    stem: 'An activity on your project has an Early Start (ES) of day 10, Late Start (LS) of day 14, and Duration of 5 days. What is its total float, and is it on the critical path?',
    options: [
      'Float is 0 days; yes, it is on the critical path.',
      'Float is 4 days; no, it is not on the critical path.',
      'Float is 5 days; yes, it is on the critical path.',
      'Float is 9 days; no, it is not on the critical path.'
    ],
    answer: 1,
    explanation: 'Total Float = LS - ES = 14 - 10 = 4 days. Critical path activities have 0 float (unless negative float exists), so this activity is not on the critical path.'
  },
  {
    id: 'q-pr5',
    domain: 'Process',
    topic: 'Quality Management',
    stem: 'You want to identify which categories of software defects occur most frequently so the team can focus fixes where they matter most (80/20 rule). Which tool should you use?',
    options: [
      'Control chart',
      'Pareto chart',
      'Scatter diagram',
      'Resource histogram'
    ],
    answer: 1,
    explanation: 'A Pareto chart ranks defect categories from highest to lowest frequency with a cumulative percentage line, applying the 80/20 rule to prioritize improvements.'
  },
  {
    id: 'q-pr6',
    domain: 'Process',
    topic: 'Procurement',
    stem: 'You are hiring a vendor for an innovative R&D product where requirements are uncertain and expected to evolve. Which contract type minimizes seller risk and fits best?',
    options: [
      'Firm Fixed Price (FFP)',
      'Cost Plus Fixed Fee (CPFF) or Time & Materials (T&M)',
      'Fixed Price with Economic Price Adjustment (FP-EPA)',
      'Lump sum penalty contract'
    ],
    answer: 1,
    explanation: 'When scope is poorly defined or evolving (like R&D), a cost-reimbursable (CPFF) or T&M contract provides flexibility and avoids massive vendor contingencies.'
  },
  {
    id: 'q-pr7',
    domain: 'Process',
    topic: 'Communications',
    stem: 'Your project team grows from 6 people to 10 people. How many total communication channels exist now?',
    options: [
      '15 channels',
      '36 channels',
      '45 channels',
      '90 channels'
    ],
    answer: 2,
    explanation: 'Communication channels = n(n - 1) / 2. For n = 10: 10 × 9 / 2 = 45 channels (up from 15 when n = 6).'
  },
  {
    id: 'q-b1',
    domain: 'Business',
    topic: 'Compliance & Regulations',
    stem: 'Halfway through a healthcare analytics project, a new data-privacy law is passed requiring encryption at rest before launch. What should you do FIRST?',
    options: [
      'Ignore the new law until Phase 2 since the project charter is already signed.',
      'Assess the compliance impact on scope, schedule, cost, and risk, update the compliance register, and escalate to the sponsor/CCB.',
      'Immediately purchase encryption software from your personal budget.',
      'Cancel the project without analysis.'
    ],
    answer: 1,
    explanation: 'Legal/regulatory compliance is mandatory. Assess the impact thoroughly, document it in the compliance/risk registers, and bring options and change requests to the sponsor/governance board.'
  },
  {
    id: 'q-b2',
    domain: 'Business',
    topic: 'Benefits & Value Delivery',
    stem: 'Midway through a mobile app project, a competitor releases an identical free feature, reducing the expected ROI of your project by 60%. What should the project manager do?',
    options: [
      'Keep executing as planned to avoid wasting sunk costs.',
      'Review the business case and benefits realization plan with the sponsor to decide whether to pivot, adapt scope, or terminate.',
      'Hide the competitor analysis from leadership so team morale stays high.',
      'Double the project budget to add unrequested features.'
    ],
    answer: 1,
    explanation: 'Projects exist to deliver business value—not just complete tasks. When external market conditions alter the business case, the PM must engage the sponsor to re-evaluate viability and pivot or close if value is gone.'
  },
  {
    id: 'q-b3',
    domain: 'Business',
    topic: 'Organizational Change',
    stem: 'Your project successfully delivers a new workflow tool on time and under budget, but adoption is only 20% one month after launch. What was most likely overlooked?',
    options: [
      'Critical path compression',
      'Organizational change management, stakeholder readiness, and benefits sustainment planning',
      'Earned Value calculations',
      'Vendor bid evaluation'
    ],
    answer: 1,
    explanation: 'Delivering output is not enough; organizational change management (training, sponsorship, communication, and culture readiness) drives adoption and realizes benefits.'
  }
];

export const STUDY_GUIDES = [
  {
    domain: 'People',
    title: 'People Domain (42% of Exam)',
    bullets: [
      'Lead with Servant Leadership: remove impediments, shield the team, empower decisions.',
      'Conflict resolution order: Collaborate/Problem-Solve (best) > Compromise > Smooth > Force > Withdraw.',
      'Emotional Intelligence: self-awareness, empathy, praise publicly, coach privately.',
      'Virtual/hybrid teams: create a Team Charter with communication norms, rotating hours, and shared tools.',
      'Stakeholder engagement: analyze Power/Interest early; tailor updates; engage resistant stakeholders directly.'
    ]
  },
  {
    domain: 'Process',
    title: 'Process Domain (50% of Exam)',
    bullets: [
      'Choose the right lifecycle: Predictive (stable scope), Agile (high uncertainty/change), Hybrid (mix of both).',
      'Predictive change requests MUST go through formal Integrated Change Control (log → analyze → CCB).',
      'Agile changes go through the Product Backlog; Product Owner prioritizes value.',
      'Risk responses: Negative (Escalate, Avoid, Transfer, Mitigate, Accept); Positive (Escalate, Exploit, Share, Enhance, Accept).',
      'Quality over Inspection: prevent defects via processes rather than relying only on testing at the end.'
    ]
  },
  {
    domain: 'Business',
    title: 'Business Environment (8% of Exam)',
    bullets: [
      'Always tie project decisions back to strategic alignment and measurable business value.',
      'Regulatory/legal compliance is non-negotiable — evaluate impact and escalate promptly.',
      'Track external shifts (competitors, market changes, regulations) using PESTLE / environment scans.',
      'Plan Benefits Realization & Transition early so outputs actually turn into sustained adoption.',
      'Sunk cost fallacy: never keep funding a project that no longer delivers viable business value.'
    ]
  }
];

export const FORMULAS = [
  { name: 'CPI (Cost Performance Index)', formula: 'EV / AC', meaning: '> 1 under budget, < 1 over budget' },
  { name: 'SPI (Schedule Performance Index)', formula: 'EV / PV', meaning: '> 1 ahead of schedule, < 1 behind' },
  { name: 'CV (Cost Variance)', formula: 'EV - AC', meaning: 'Positive = good, Negative = over budget' },
  { name: 'SV (Schedule Variance)', formula: 'EV - PV', meaning: 'Positive = ahead, Negative = behind' },
  { name: 'EAC (Typical CPI)', formula: 'BAC / CPI', meaning: 'Forecast if current cost efficiency continues' },
  { name: 'ETC (Estimate to Complete)', formula: 'EAC - AC', meaning: 'Remaining budget needed from now' },
  { name: 'TCPI', formula: '(BAC - EV) / (BAC - AC)', meaning: 'Efficiency required to hit BAC' },
  { name: 'PERT / Three-Point Estimate', formula: '(O + 4M + P) / 6', meaning: 'Weighted Beta distribution estimate' },
  { name: 'Standard Deviation (PERT)', formula: '(P - O) / 6', meaning: 'Uncertainty spread of activity estimate' },
  { name: 'Total Float', formula: 'LS - ES  or  LF - EF', meaning: 'Delay allowed without delaying project end' },
  { name: 'Communication Channels', formula: 'n(n - 1) / 2', meaning: 'Total 1-to-1 pathways among n stakeholders' },
  { name: 'EMV (Expected Monetary Value)', formula: 'Probability × Impact', meaning: 'Risk/decision tree financial expectation' }
];

export const FLASHCARDS = [
  { term: 'Servant Leadership', def: 'Leading by serving the team first: removing impediments, coaching, shielding distractions, and enabling self-organization.' },
  { term: 'Definition of Done (DoD)', def: 'Shared checklist of quality criteria a backlog item must meet before being considered complete/potentially shippable.' },
  { term: 'Risk Register vs Issue Log', def: 'Risk = uncertain future event (may happen). Issue = current problem that has already happened and needs active resolution.' },
  { term: 'Gold Plating vs Scope Creep', def: 'Gold plating = team adds unrequested extras voluntarily. Scope creep = uncontrolled scope expansion without formal change approval.' },
  { term: 'Crashing vs Fast Tracking', def: 'Crashing = add resources/money to shorten critical path (raises cost). Fast tracking = overlap sequential tasks (raises risk/rework).' },
  { term: 'CPI < 1 and SPI < 1', def: 'CPI < 1 means over budget; SPI < 1 means behind schedule. Both need immediate root-cause analysis and corrective action.' },
  { term: 'Contingency vs Management Reserve', def: 'Contingency = known-unknowns (inside cost baseline, PM controls). Management = unknown-unknowns (outside baseline, sponsor approves).' },
  { term: 'Pareto Chart (80/20 Rule)', def: 'Bar chart sorted by frequency showing the vital few causes responsible for the majority of defects.' }
];
