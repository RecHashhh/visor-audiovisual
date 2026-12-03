"""Consulta e invitación de cuentas de Entra con el token de aplicación."""
import re
import requests

ENTRA_USERS_URL = 'https://entra.microsoft.com/#view/Microsoft_AAD_UsersAndTenants/UserManagementMenuBlade/~/AllUsers'
INVITE_PERMISSION_ERROR = 'Falta el permiso User.Invite.All en la app'


def email_address(value):
    if not isinstance(value, str) or len(value) > 254 or not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', value.strip()):
        raise ValueError('Escribe un correo válido')
    return value.strip().lower()


def account_status(email, token):
    email = email_address(email).replace("'", "''")
    response = requests.get('https://graph.microsoft.com/v1.0/users',
        headers={'Authorization': f'Bearer {token}'}, params={
            '$filter': f"mail eq '{email}' or userPrincipalName eq '{email}' or otherMails/any(m:m eq '{email}')",
            '$select': 'id,userType,externalUserState,accountEnabled',
        }, timeout=(3, 12))
    response.raise_for_status()
    users = response.json().get('value', [])
    allowed = [u for u in users if u.get('userType') == 'Member' or
               (u.get('userType') == 'Guest' and u.get('externalUserState') == 'Accepted')]
    if any(u.get('accountEnabled', True) for u in allowed):
        return {'status': 'allowed', 'label': 'Puede entrar'}
    if allowed:
        return {'status': 'disabled', 'label': 'Cuenta deshabilitada'}
    if users:
        return {'status': 'pending', 'label': 'Invitación pendiente'}
    return {'status': 'missing', 'label': 'No está en el tenant'}


def invite_account(email, token):
    email = email_address(email)
    current = account_status(email, token)
    if current['status'] != 'missing':
        return current
    response = requests.post('https://graph.microsoft.com/v1.0/invitations',
        headers={'Authorization': f'Bearer {token}'}, json={
            'invitedUserEmailAddress': email, 'inviteRedirectUrl': 'https://hub.ripconciv.com',
            'sendInvitationMessage': True,
        }, timeout=(3, 12))
    if response.status_code == 403:
        return {'status': 'missing', 'label': 'No está en el tenant', 'error': INVITE_PERMISSION_ERROR,
                'adminUrl': ENTRA_USERS_URL}
    response.raise_for_status()
    return {'status': 'pending', 'label': 'Invitación pendiente'}
