-- Bug fix: money lent gets its own spend category, sorted right after Other (12). Once the person is named for the
-- whole amount, my_share is 0, so it never counts toward Spent or the Budget.
insert into public.categories (name, emoji, sort, kind) values ('Lent', '💸', 13, 'spend');
