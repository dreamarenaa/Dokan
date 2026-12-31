// V1 laboratory contract. No deployment script and no mainnet authorization.
message(0x44410001) SetPaused { paused: Bool; }
message(0x44410002) SetOperator { operator: Address; }
message(0x44410003) SetBudget { budget: Int as coins; }
message(0x44410004) Pay { id: Int as uint64; destination: Address; amount: Int as coins; }
message(0x44410005) AnnounceSuccessor { successor: Address; }
message(0x44410006) PaymentMarker { id: Int as uint64; }

contract DreamTreasury {
    owner: Address;
    operator: Address;
    paused: Bool;
    budget: Int as coins;
    lastId: Int as uint64;
    successor: Address?;

    init(owner: Address, operator: Address) {
        require(owner != operator, "separate roles");
        self.owner = owner;
        self.operator = operator;
        self.paused = true;
        self.budget = 0;
        self.lastId = 0;
        self.successor = null;
    }
    receive() {}
    // Standard TON comment deposits; sender funds compute/storage costs.
    receive(msg: Slice) {
        require(msg.bits() >= 32, "invalid comment");
        require(msg.loadUint(32) == 0, "unsupported opcode");
    }
    receive(msg: SetPaused) {
        require(sender() == self.owner, "owner only");
        self.paused = msg.paused;
    }
    receive(msg: SetOperator) {
        require(sender() == self.owner, "owner only");
        require(self.paused, "pause first");
        require(msg.operator != self.owner && msg.operator != myAddress(), "separate roles");
        self.operator = msg.operator;
        self.budget = 0;
    }
    receive(msg: SetBudget) {
        require(sender() == self.owner && self.paused, "owner paused only");
        // Owner-approved cumulative spend allowance; not a user daily cap.
        require(msg.budget <= myBalance() - ton("0.2"), "budget exceeds reserve");
        self.budget = msg.budget;
    }
    receive(msg: AnnounceSuccessor) {
        require(sender() == self.owner && self.paused, "owner paused only");
        require(msg.successor != myAddress() && msg.successor != self.operator, "invalid successor");
        self.successor = msg.successor;
        self.budget = 0;
    }
    receive(msg: Pay) {
        require(sender() == self.operator, "operator only");
        require(!self.paused && self.successor == null, "paused or migrating");
        require(msg.id > self.lastId, "replay");
        require(msg.amount > 0 && msg.amount <= ton("1200"), "amount limit");
        require(msg.amount <= self.budget, "budget limit");
        require(msg.destination != myAddress() && msg.destination != self.operator, "disallowed destination");
        // Attached gas is explicitly separate from the user payment.
        require(context().value >= ton("0.05"), "separate gas required");
        require(myBalance() >= msg.amount + ton("0.2") + context().value, "reserve");
        self.lastId = msg.id;
        self.budget -= msg.amount;
        nativeReserve(ton("0.2"), ReserveExact);
        send(SendParameters{
            to: msg.destination,
            value: msg.amount,
            bounce: true,
            mode: SendPayGasSeparately,
            body: PaymentMarker{id: msg.id}.toCell()
        });
    }
    // Never re-enable a consumed id on bounce: reconcile the returned message
    // and reserve in the off-chain ledger; no automatic retry.
    bounced(msg: bounced<PaymentMarker>) {}
    get fun status(): Int { return self.lastId; }
    get fun remainingBudget(): Int { return self.budget; }
    get fun isPaused(): Bool { return self.paused; }
}
