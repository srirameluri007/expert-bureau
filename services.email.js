'use strict';
const nodemailer = require('nodemailer');

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });
  return transporter;
}

const FROM = `"${process.env.EMAIL_FROM_NAME || 'TalentBridge Staffing'}" <${process.env.EMAIL_FROM || 'hello@talentbridgestaffing.ca'}>`;
const ADMIN = process.env.EMAIL_ADMIN || 'admin@talentbridgestaffing.ca';
const FRONTEND = process.env.FRONTEND_URL || 'https://talentbridgestaffing.ca';

async function send(to, subject, html) {
  if (!process.env.SMTP_USER || process.env.NODE_ENV === 'test') {
    console.log(`[EMAIL] To: ${to} | Subject: ${subject}`);
    return { messageId: 'mock-id' };
  }
  return getTransporter().sendMail({ from: FROM, to, subject, html });
}

// ── EMAIL TEMPLATES ──

async function sendCandidateWelcome(candidate) {
  const html = `
    <div style="font-family:Inter,sans-serif;max-width:600px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e5e7eb">
      <div style="background:linear-gradient(135deg,#0D1117,#1E2535);padding:40px 32px;text-align:center">
        <h1 style="color:#fff;font-size:24px;margin:0">Welcome to TalentBridge</h1>
        <p style="color:rgba(255,255,255,0.6);margin:8px 0 0">Your profile has been received</p>
      </div>
      <div style="padding:36px 32px">
        <p style="color:#374151;font-size:16px">Hi <strong>${candidate.first_name}</strong>,</p>
        <p style="color:#6B7280;line-height:1.7">Thank you for registering with TalentBridge Staffing. A dedicated recruiter will review your profile within <strong>2 business days</strong> and reach out if we have a match.</p>
        <div style="background:#F9FAFB;border-radius:10px;padding:20px;margin:24px 0">
          <p style="margin:0;font-size:14px;color:#6B7280"><strong style="color:#111">What happens next:</strong></p>
          <ol style="color:#6B7280;font-size:14px;padding-left:18px;margin:10px 0 0">
            <li style="margin-bottom:8px">Our recruiter reviews your background and experience</li>
            <li style="margin-bottom:8px">We match you with relevant openings in our network</li>
            <li>We'll reach out to schedule an introductory call</li>
          </ol>
        </div>
        <a href="${FRONTEND}/#openings" style="display:inline-block;background:#2D6EF5;color:#fff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:600">Browse Open Roles →</a>
      </div>
      <div style="border-top:1px solid #F3F4F6;padding:20px 32px;text-align:center">
        <p style="color:#9CA3AF;font-size:13px;margin:0">TalentBridge Staffing · 100 King St W, Toronto ON · <a href="${FRONTEND}" style="color:#2D6EF5">talentbridgestaffing.ca</a></p>
      </div>
    </div>`;
  return send(candidate.email, 'Welcome to TalentBridge Staffing — Your Profile Has Been Received', html);
}

async function sendCandidateNotificationToAdmin(candidate) {
  const html = `<div style="font-family:sans-serif;padding:24px">
    <h2>New Candidate Registration</h2>
    <table style="border-collapse:collapse;width:100%">
      <tr><td style="padding:8px;border:1px solid #ddd;font-weight:bold">Name</td><td style="padding:8px;border:1px solid #ddd">${candidate.first_name} ${candidate.last_name}</td></tr>
      <tr><td style="padding:8px;border:1px solid #ddd;font-weight:bold">Email</td><td style="padding:8px;border:1px solid #ddd">${candidate.email}</td></tr>
      <tr><td style="padding:8px;border:1px solid #ddd;font-weight:bold">Role</td><td style="padding:8px;border:1px solid #ddd">${candidate.job_title || 'N/A'}</td></tr>
      <tr><td style="padding:8px;border:1px solid #ddd;font-weight:bold">Experience</td><td style="padding:8px;border:1px solid #ddd">${candidate.years_experience || 'N/A'}</td></tr>
      <tr><td style="padding:8px;border:1px solid #ddd;font-weight:bold">Availability</td><td style="padding:8px;border:1px solid #ddd">${candidate.availability}</td></tr>
      <tr><td style="padding:8px;border:1px solid #ddd;font-weight:bold">Phone</td><td style="padding:8px;border:1px solid #ddd">${candidate.phone || 'N/A'}</td></tr>
    </table>
    <p><a href="${FRONTEND}/admin">View in Admin Dashboard →</a></p>
  </div>`;
  return send(ADMIN, `🆕 New Candidate: ${candidate.first_name} ${candidate.last_name}`, html);
}

async function sendTalentRequestConfirmation(request) {
  const html = `
    <div style="font-family:Inter,sans-serif;max-width:600px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e5e7eb">
      <div style="background:linear-gradient(135deg,#0D1117,#1E2535);padding:40px 32px;text-align:center">
        <h1 style="color:#fff;font-size:24px;margin:0">Talent Request Received</h1>
        <p style="color:rgba(255,255,255,0.6);margin:8px 0 0">We'll follow up within 24 hours</p>
      </div>
      <div style="padding:36px 32px">
        <p style="color:#374151;font-size:16px">Hi <strong>${request.contact_name}</strong>,</p>
        <p style="color:#6B7280;line-height:1.7">Thank you for submitting a talent request for <strong>${request.role_title}</strong>. A dedicated recruiter will review your requirements and reach out within <strong>24 business hours</strong>.</p>
        <div style="background:#EFF4FF;border-left:4px solid #2D6EF5;border-radius:0 8px 8px 0;padding:16px 20px;margin:24px 0">
          <p style="margin:0;font-size:14px;color:#1E2535"><strong>Role:</strong> ${request.role_title}<br>
          <strong>Type:</strong> ${request.employment_type || 'TBD'}<br>
          <strong>Industry:</strong> ${request.industry || 'TBD'}</p>
        </div>
        <p style="color:#6B7280;font-size:14px">Questions? Call us at <strong>+1 (416) 555-0100</strong> or reply to this email.</p>
      </div>
      <div style="border-top:1px solid #F3F4F6;padding:20px 32px;text-align:center">
        <p style="color:#9CA3AF;font-size:13px;margin:0">TalentBridge Staffing · 100 King St W, Toronto ON</p>
      </div>
    </div>`;
  return send(request.email, `Talent Request Confirmed — ${request.role_title}`, html);
}

async function sendTalentRequestToAdmin(request) {
  const html = `<div style="font-family:sans-serif;padding:24px">
    <h2 style="color:#EF4444">🚨 New Talent Request</h2>
    <table style="border-collapse:collapse;width:100%">
      <tr><td style="padding:8px;border:1px solid #ddd;font-weight:bold">Company</td><td style="padding:8px;border:1px solid #ddd">${request.company_name}</td></tr>
      <tr><td style="padding:8px;border:1px solid #ddd;font-weight:bold">Contact</td><td style="padding:8px;border:1px solid #ddd">${request.contact_name}</td></tr>
      <tr><td style="padding:8px;border:1px solid #ddd;font-weight:bold">Email</td><td style="padding:8px;border:1px solid #ddd">${request.email}</td></tr>
      <tr><td style="padding:8px;border:1px solid #ddd;font-weight:bold">Role</td><td style="padding:8px;border:1px solid #ddd"><strong>${request.role_title}</strong></td></tr>
      <tr><td style="padding:8px;border:1px solid #ddd;font-weight:bold">Type</td><td style="padding:8px;border:1px solid #ddd">${request.employment_type}</td></tr>
      <tr><td style="padding:8px;border:1px solid #ddd;font-weight:bold">Industry</td><td style="padding:8px;border:1px solid #ddd">${request.industry}</td></tr>
      <tr><td style="padding:8px;border:1px solid #ddd;font-weight:bold">Start Date</td><td style="padding:8px;border:1px solid #ddd">${request.target_start_date || 'ASAP'}</td></tr>
    </table>
    ${request.description ? `<p><strong>Details:</strong> ${request.description}</p>` : ''}
  </div>`;
  return send(ADMIN, `🚨 New Talent Request: ${request.role_title} @ ${request.company_name}`, html);
}

async function sendContactConfirmation(contact) {
  const html = `
    <div style="font-family:Inter,sans-serif;max-width:600px;margin:0 auto;padding:32px">
      <h2 style="color:#0D1117">Thanks for reaching out, ${contact.name}!</h2>
      <p style="color:#6B7280;line-height:1.7">We've received your message and will reply within <strong>4 business hours</strong>.</p>
      <div style="background:#F9FAFB;border-radius:8px;padding:16px;margin:20px 0">
        <p style="margin:0;font-size:14px;color:#6B7280"><strong>Your message:</strong><br>"${contact.message}"</p>
      </div>
      <p style="color:#9CA3AF;font-size:13px">Need immediate help? Call +1 (416) 555-0100</p>
    </div>`;
  return send(contact.email, 'We received your message — TalentBridge Staffing', html);
}

async function sendApplicationConfirmation(application, jobTitle) {
  const html = `
    <div style="font-family:Inter,sans-serif;max-width:600px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e5e7eb">
      <div style="background:linear-gradient(135deg,#0D1117,#1E2535);padding:40px 32px;text-align:center">
        <h1 style="color:#fff;font-size:22px;margin:0">Application Submitted!</h1>
      </div>
      <div style="padding:32px">
        <p style="color:#374151">Hi <strong>${application.first_name}</strong>,</p>
        <p style="color:#6B7280;line-height:1.7">Your application for <strong>${jobTitle}</strong> has been received. A recruiter will review your profile and be in touch within <strong>5 business days</strong>.</p>
        <a href="${FRONTEND}/#openings" style="display:inline-block;background:#2D6EF5;color:#fff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:600;margin-top:16px">Browse More Jobs →</a>
      </div>
    </div>`;
  return send(application.email, `Application Received — ${jobTitle}`, html);
}

module.exports = {
  send,
  sendCandidateWelcome,
  sendCandidateNotificationToAdmin,
  sendTalentRequestConfirmation,
  sendTalentRequestToAdmin,
  sendContactConfirmation,
  sendApplicationConfirmation
};
