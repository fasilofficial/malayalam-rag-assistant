import { DatasetQuestion } from "./types";

export const SAMPLE_DATASET_ID = "sample_kerala_gov_template_v1";

export const SAMPLE_DATASET_QUESTIONS: DatasetQuestion[] = [
  {
    id: "Q001_ML",
    group_id: "GRP_RATION_APPLY",
    question: "പുതിയ റേഷൻ കാർഡിന് അപേക്ഷിക്കാൻ എന്തൊക്കെ രേഖകൾ ആവശ്യമാണ്?",
    language: "Malayalam",
    category: "Ration Card",
    reference_answer:
      "[SAMPLE TEMPLATE] Replace with verified reference answer from official Civil Supplies Kerala documentation.",
    expected_facts: [
      "Identity proof / Aadhaar",
      "Address proof / Residence certificate",
      "Income details / Passport photo",
    ],
    source_url: "",
    source_document: "",
  },
  {
    id: "Q001_MG",
    group_id: "GRP_RATION_APPLY",
    question: "Puthiya ration cardinu apekshikkan enthokke rekhakal aavashyamanu?",
    language: "Manglish",
    category: "Ration Card",
    reference_answer:
      "[SAMPLE TEMPLATE] Replace with verified reference answer from official Civil Supplies Kerala documentation.",
    expected_facts: [
      "Identity proof / Aadhaar",
      "Address proof / Residence certificate",
      "Income details / Passport photo",
    ],
    source_url: "",
    source_document: "",
  },
  {
    id: "Q001_EN",
    group_id: "GRP_RATION_APPLY",
    question: "What documents are required to apply for a new ration card in Kerala?",
    language: "English",
    category: "Ration Card",
    reference_answer:
      "[SAMPLE TEMPLATE] Replace with verified reference answer from official Civil Supplies Kerala documentation.",
    expected_facts: [
      "Identity proof / Aadhaar",
      "Address proof / Residence certificate",
      "Income details / Passport photo",
    ],
    source_url: "",
    source_document: "",
  },
  {
    id: "Q002_ML",
    group_id: "GRP_INCOME_CERT",
    question: "വരുമാന സർട്ടിഫിക്കറ്റ് എങ്ങനെ ലഭിക്കും?",
    language: "Malayalam",
    category: "Income Certificate",
    reference_answer:
      "[SAMPLE TEMPLATE] Replace with verified reference answer from official e-District Kerala documentation.",
    expected_facts: [
      "Apply via e-District portal or Akshaya Centre",
      "Submit required identity and income proof",
    ],
    source_url: "",
    source_document: "",
  },
  {
    id: "Q002_MG",
    group_id: "GRP_INCOME_CERT",
    question: "Income certificate engane apply cheyyam?",
    language: "Manglish",
    category: "Income Certificate",
    reference_answer:
      "[SAMPLE TEMPLATE] Replace with verified reference answer from official e-District Kerala documentation.",
    expected_facts: [
      "Apply via e-District portal or Akshaya Centre",
      "Submit required identity and income proof",
    ],
    source_url: "",
    source_document: "",
  },
  {
    id: "Q002_EN",
    group_id: "GRP_INCOME_CERT",
    question: "How can I apply for an income certificate in Kerala?",
    language: "English",
    category: "Income Certificate",
    reference_answer:
      "[SAMPLE TEMPLATE] Replace with verified reference answer from official e-District Kerala documentation.",
    expected_facts: [
      "Apply via e-District portal or Akshaya Centre",
      "Submit required identity and income proof",
    ],
    source_url: "",
    source_document: "",
  },
];
