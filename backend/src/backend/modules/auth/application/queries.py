from backend.modules.auth.domain.account import Account, AccountReader, Tokens
from backend.shared.errors import Unauthorized


def identify(accounts: AccountReader, tokens: Tokens, token: str) -> Account:
    account = accounts.by_id(tokens.identify(token))
    if account is None or not account.active:
        raise Unauthorized
    return account
