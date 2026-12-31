"""Generates realistic multi-page sample PDFs (fictional company "Orion Dynamics") for demos and tests.

Usage:  python samples/generate_samples.py    (requires `pip install fpdf2`)
"""
from __future__ import annotations

from pathlib import Path

from fpdf import FPDF

OUT = Path(__file__).parent

DOCS = {
    "Orion_Employee_Handbook_2026.pdf": (
        "Orion Dynamics Employee Handbook 2026",
        [
            [
                ("1. Welcome and Purpose",
                 "This handbook describes the policies, benefits and expectations that apply to all full-time and "
                 "part-time employees of Orion Dynamics Inc. It replaces all previous versions and is effective from "
                 "January 1, 2026. Where local law grants employees greater rights, local law prevails. Questions about "
                 "this handbook should be directed to the People Operations team at people@oriondynamics.example."),
                ("2. Working Hours",
                 "Standard working hours are 40 hours per week. Core collaboration hours are 10:00 to 15:00 in the "
                 "employee's local time zone, during which employees are expected to be reachable. Outside core hours, "
                 "employees may arrange their schedule flexibly with the agreement of their manager. Overtime for "
                 "non-exempt employees must be approved in advance by a manager and is compensated at 1.5 times the "
                 "regular hourly rate."),
            ],
            [
                ("3. Paid Time Off (PTO)",
                 "Full-time employees accrue 1.75 days of paid time off per month, for a total of 21 days per year. "
                 "Employees with more than five years of continuous service accrue an additional 5 days per year, for a "
                 "total of 26 days. A maximum of 10 unused PTO days may be carried over into the next calendar year; any "
                 "excess days are forfeited on March 31. PTO requests of more than 5 consecutive working days must be "
                 "submitted at least 30 days in advance through the Workday portal."),
                ("4. Sick Leave",
                 "Employees receive 10 days of paid sick leave per year, separate from PTO. Sick leave does not carry "
                 "over. For absences longer than 3 consecutive working days, a medical certificate must be provided to "
                 "People Operations. Employees may also use sick leave to care for an immediate family member."),
                ("5. Parental Leave",
                 "Primary caregivers are entitled to 20 weeks of fully paid parental leave, and secondary caregivers to "
                 "8 weeks of fully paid leave, available within 12 months of the birth or adoption of a child. Employees "
                 "become eligible for parental leave after 6 months of employment."),
            ],
            [
                ("6. Remote and Hybrid Work",
                 "Orion Dynamics operates a hybrid model. Employees assigned to an office are expected to work on-site "
                 "at least 2 days per week, typically Tuesday and Thursday, which are designated as team days. Fully "
                 "remote roles are designated in the employment contract. Employees may work from another country for "
                 "up to 30 days per calendar year with prior approval from their manager and the Legal team, to ensure "
                 "tax and immigration compliance. Each remote employee receives a one-time home office stipend of "
                 "USD 1,200 and a monthly internet allowance of USD 60."),
                ("7. Equipment",
                 "All employees receive a company laptop, which is refreshed every 3 years. Company equipment must not "
                 "be used by family members or for personal commercial activities. Lost or stolen devices must be "
                 "reported to the IT Service Desk within 24 hours."),
            ],
            [
                ("8. Travel and Expense Policy",
                 "Business travel must be booked through the corporate travel platform Navan. Economy class is required "
                 "for flights under 6 hours; premium economy is permitted for flights of 6 hours or longer, and business "
                 "class requires approval from a Vice President. The daily meal allowance is USD 75 for domestic travel "
                 "and USD 100 for international travel. Hotel stays are capped at USD 250 per night, or USD 350 per night "
                 "in high-cost cities such as New York, London, San Francisco, Zurich and Tokyo."),
                ("9. Expense Reimbursement",
                 "Expense reports must be submitted in Expensify within 30 days of the expense being incurred, together "
                 "with itemised receipts for any single expense above USD 25. Approved expenses are reimbursed in the "
                 "next payroll cycle. Alcohol is not reimbursable except at client entertainment events approved in "
                 "advance by a Director."),
            ],
            [
                ("10. Learning and Development",
                 "Every employee has an annual learning budget of USD 2,000 that can be used for courses, "
                 "certifications, conferences and books related to their role. Unused learning budget does not roll "
                 "over. Employees who receive more than USD 5,000 in tuition support for a degree program and leave "
                 "within 12 months of completion must repay the amount on a pro-rata basis."),
                ("11. Health Benefits",
                 "Orion Dynamics covers 90% of medical, dental and vision insurance premiums for employees and 75% for "
                 "dependants. Employees are eligible from their first day of employment. The company also contributes "
                 "USD 1,000 per year to a Health Savings Account for employees enrolled in the high-deductible plan."),
                ("12. Retirement Plan",
                 "Employees may participate in the 401(k) plan from their first day. The company matches 100% of "
                 "employee contributions up to 4% of base salary, plus 50% of contributions on the next 2%. Company "
                 "matching contributions vest over 3 years."),
            ],
        ],
    ),
    "Orion_Information_Security_Policy.pdf": (
        "Orion Dynamics Information Security Policy (ISP-01, v4.2)",
        [
            [
                ("1. Scope",
                 "This policy applies to all employees, contractors and third parties who access Orion Dynamics "
                 "information systems or data. The Chief Information Security Officer (CISO), currently Maria Delgado, "
                 "owns this policy and reviews it at least annually. Violations may result in disciplinary action up "
                 "to and including termination."),
                ("2. Data Classification",
                 "All information is classified into four levels. Public: approved for public release. Internal: "
                 "general business information not intended for the public. Confidential: sensitive business data such "
                 "as customer records, contracts and financial forecasts. Restricted: the most sensitive data, including "
                 "source code for the Helios platform, encryption keys, and personal health information. Restricted data "
                 "must be encrypted at rest with AES-256 and in transit with TLS 1.2 or higher."),
            ],
            [
                ("3. Password and Authentication Requirements",
                 "Passwords must be at least 14 characters long and must not be reused across the last 12 passwords. "
                 "Passwords for standard accounts do not expire on a schedule but must be changed immediately if a "
                 "compromise is suspected. Multi-factor authentication (MFA) is mandatory for all systems that support "
                 "it, including email, VPN, source code repositories and cloud consoles. SMS-based MFA is not permitted; "
                 "employees must use the Okta Verify app or a FIDO2 hardware security key. Privileged administrators "
                 "must use hardware security keys."),
                ("4. Access Control",
                 "Access is granted based on the principle of least privilege. Access reviews for Confidential and "
                 "Restricted systems are performed quarterly by system owners. Accounts of departing employees must be "
                 "disabled within 4 hours of their termination time. Shared accounts are prohibited."),
            ],
            [
                ("5. Security Incident Response",
                 "Any suspected security incident, including phishing emails, lost devices, malware or unauthorized "
                 "access, must be reported to the Security Operations Center immediately via security@oriondynamics.example "
                 "or the #sec-incidents Slack channel. The SOC operates 24/7. Incidents are categorised by severity: "
                 "SEV-1 (critical, e.g. confirmed data breach) requires a response within 15 minutes; SEV-2 (high) within "
                 "1 hour; SEV-3 (medium) within 8 hours; SEV-4 (low) within 3 business days. For confirmed breaches "
                 "involving personal data, the Legal team notifies affected regulators within 72 hours as required by "
                 "GDPR."),
                ("6. Phishing Simulations",
                 "The security team runs monthly phishing simulations. Employees who click on two simulated phishing "
                 "links within a 6-month period must complete additional security awareness training within 14 days."),
            ],
            [
                ("7. Acceptable Use of AI Tools",
                 "Employees may use company-approved generative AI tools for Internal data. Confidential or Restricted "
                 "data, including customer data and Helios source code, must never be entered into public AI services. "
                 "Approved tools are listed on the IT intranet page and are reviewed by the AI Governance Board every "
                 "quarter."),
                ("8. Backups and Business Continuity",
                 "Production databases are backed up every 6 hours and backups are retained for 35 days. Backups are "
                 "stored in a separate cloud region and restore tests are performed monthly. The recovery time objective "
                 "(RTO) for the Helios platform is 4 hours and the recovery point objective (RPO) is 1 hour."),
                ("9. Vendor Security",
                 "Vendors that process Confidential or Restricted data must hold a SOC 2 Type II report or ISO 27001 "
                 "certification and must complete a security questionnaire before contract signature. Vendor "
                 "assessments are renewed every 2 years."),
            ],
        ],
    ),
    "Orion_Q3_2026_Financial_Report.pdf": (
        "Orion Dynamics - Q3 2026 Quarterly Business Report",
        [
            [
                ("Executive Summary",
                 "Orion Dynamics delivered record results in the third quarter of fiscal 2026 (July 1 to September 30, "
                 "2026). Total revenue reached USD 148.6 million, an increase of 23% year over year compared with "
                 "USD 120.8 million in Q3 2025. Gross margin improved to 74.2% from 71.5% a year earlier. Operating income "
                 "was USD 18.9 million, representing an operating margin of 12.7%. The company ended the quarter with "
                 "USD 412 million in cash and short-term investments and no long-term debt."),
                ("Customer Metrics",
                 "The number of enterprise customers with annual recurring revenue (ARR) above USD 100,000 grew to 1,140, "
                 "up 31% year over year. Net revenue retention was 118%. Total ARR reached USD 590 million. Customer "
                 "churn remained low at 4.1% on an annualised basis."),
            ],
            [
                ("Segment Performance",
                 "The Helios Cloud Platform segment generated revenue of USD 97.3 million, up 34% year over year, and now "
                 "represents 65% of total revenue. The Professional Services segment generated USD 21.8 million, down 2% "
                 "year over year as the company continued to shift implementation work to certified partners. The Edge "
                 "Devices segment generated USD 29.5 million, up 11% year over year, driven by strong demand for the "
                 "Orion E7 industrial sensor gateway in the manufacturing sector."),
                ("Regional Performance",
                 "North America contributed 58% of revenue (USD 86.2 million), EMEA contributed 29% (USD 43.1 million) and "
                 "Asia-Pacific contributed 13% (USD 19.3 million). Asia-Pacific was the fastest-growing region, with "
                 "revenue up 41% year over year following the opening of the Singapore office in March 2026."),
            ],
            [
                ("Operating Expenses",
                 "Research and development expenses were USD 39.4 million (26.5% of revenue). Sales and marketing "
                 "expenses were USD 41.2 million (27.7% of revenue). General and administrative expenses were "
                 "USD 10.8 million (7.3% of revenue). Headcount at the end of the quarter was 2,315 employees, compared "
                 "with 2,040 at the end of Q3 2025."),
                ("Strategic Highlights",
                 "During the quarter Orion Dynamics completed the acquisition of Lumen Analytics, a startup specialising "
                 "in predictive maintenance models, for USD 64 million in cash. The company also launched Helios Copilot, "
                 "a generative AI assistant embedded in the Helios Cloud Platform, which was adopted by 210 customers in "
                 "its first eight weeks."),
            ],
            [
                ("Outlook",
                 "For the fourth quarter of fiscal 2026, Orion Dynamics expects revenue between USD 156 million and "
                 "USD 160 million and an operating margin between 13% and 14%. For the full fiscal year 2026, the company "
                 "raises its revenue guidance to between USD 566 million and USD 570 million, up from the previous range "
                 "of USD 552 million to USD 560 million."),
                ("Risks",
                 "Key risks include macroeconomic uncertainty affecting enterprise IT budgets, foreign exchange "
                 "fluctuations, integration risks related to the Lumen Analytics acquisition, and supply-chain "
                 "constraints on semiconductor components used in Edge Devices."),
            ],
        ],
    ),
}


def _latin1(s: str) -> str:
    return s.encode("latin-1", "replace").decode("latin-1")


def build(filename: str, title: str, pages: list[list[tuple[str, str]]]) -> Path:
    pdf = FPDF(format="A4")
    pdf.set_margins(20, 20, 20)
    pdf.set_auto_page_break(False)
    for i, sections in enumerate(pages, start=1):
        pdf.add_page()
        pdf.set_font("Helvetica", "B", 9)
        pdf.set_text_color(120, 120, 120)
        pdf.cell(0, 6, _latin1(title), new_x="LMARGIN", new_y="NEXT")
        pdf.ln(4)
        if i == 1:
            pdf.set_font("Helvetica", "B", 18)
            pdf.set_text_color(20, 20, 40)
            pdf.multi_cell(0, 9, _latin1(title))
            pdf.ln(4)
        for heading, body in sections:
            pdf.set_font("Helvetica", "B", 13)
            pdf.set_text_color(30, 30, 60)
            pdf.multi_cell(0, 7, _latin1(heading))
            pdf.ln(1)
            pdf.set_font("Helvetica", "", 11)
            pdf.set_text_color(30, 30, 30)
            pdf.multi_cell(0, 6, _latin1(body))
            pdf.ln(4)
        pdf.set_y(-15)
        pdf.set_font("Helvetica", "", 8)
        pdf.set_text_color(140, 140, 140)
        pdf.cell(0, 6, f"Page {i} of {len(pages)}", align="C")
    path = OUT / filename
    pdf.output(str(path))
    return path


if __name__ == "__main__":
    for fname, (title, pages) in DOCS.items():
        print("wrote", build(fname, title, pages))
