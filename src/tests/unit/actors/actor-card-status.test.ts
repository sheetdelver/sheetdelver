import assert from 'node:assert/strict';
import { buildActorCardProjection, canIncludeActorCardStatuses } from '@server/services/actors/ActorService';
import { actorStore } from '@server/core/documents/primary/actors/ActorStore';
import { userStore } from '@server/core/documents/primary/users/UserStore';
import { normalizeActorCardStatuses } from '@shared/contracts/actorCardStatus';
import type { PreparedActorData } from '@shared/sdk';

export async function run() {
    const actor = { _id: 'status-test', id: 'status-test', name: 'Hero', img: '', type: 'character', system: {}, items: [], derived: {} } as PreparedActorData;
    const statuses = [{id:'dying',label:'Dying',icon:'heart',tone:'danger'}, {id:'dying',label:'Duplicate'},
        {id:'concentration',label:'Concentrating',display:'indicator',icon:'sparkles'},
        {id:'unsafe',label:'<script>not HTML</script>',icon:'https://invalid',className:'injected'},
        {id:'bad id',label:'Rejected'}, {id:'missing-label'}];
    const adapter = {getActorCardData: () => ({statuses,blocks:[{title:'HP',value:0}]})};
    assert.equal(buildActorCardProjection(actor, adapter).statuses, undefined);
    const card = buildActorCardProjection(actor, adapter, true);
    assert.equal(card.name, 'Hero'); assert.equal(card.blocks?.[0].value, 0);
    assert.equal((card.statuses as unknown[]).length, 3);
    assert.deepEqual(normalizeActorCardStatuses(statuses)[2], {id:'unsafe',label:'<script>not HTML</script>',icon:'circle',tone:'neutral',display:'badge'});
    assert.equal(buildActorCardProjection(actor, null, true).statuses, undefined);
    assert.equal(buildActorCardProjection(actor, {getActorCardData:()=>({statuses:[]})}, true).statuses, undefined);
    assert.equal(normalizeActorCardStatuses(Array.from({length:100},(_,i)=>({id:`s${i}`,label:'Status'}))).length,8);
    const image = 'systems/dnd5e/icons/svg/statuses/grappled.svg';
    assert.equal(normalizeActorCardStatuses([{id:'grappled',label:'Grappled',img:image}])[0].img,image);
    for (const img of ['https://external.invalid/a.svg','//external.invalid/a.svg','data:image/svg+xml,x',
        'javascript:alert(1)','systems/../secret.svg','systems/%2e%2e/secret.svg','systems/a.svg?x=1',
        'systems/a.svg#x','systems/a\\b.svg','systems/a\n.svg','systems/a.html','/systems/a.svg']) {
        assert.equal(normalizeActorCardStatuses([{id:'s',label:'Status',img}])[0].img,undefined, img);
    }
    await userStore.seed(async () => ['owner','observer','limited','hidden'].map(_id=>({_id,name:_id,role:1})));
    await actorStore.seed(async () => [{...actor,ownership:{owner:3,observer:2,limited:1,hidden:0}}]);
    try {
        for (const user of ['owner','observer']) assert.equal(canIncludeActorCardStatuses(true,user,actor.id),true);
        for (const user of ['limited','hidden','missing',undefined]) assert.equal(canIncludeActorCardStatuses(true,user,actor.id),false);
        for (const enabled of [false,undefined,'true']) assert.equal(canIncludeActorCardStatuses(enabled,'owner',actor.id),false);
        actorStore.patch(actor.id,{ownership:{owner:0,observer:0}});
        assert.equal(canIncludeActorCardStatuses(true,'observer',actor.id),false,'fresh authority removes statuses after revocation');
        actorStore.clear('retired');
        assert.equal(canIncludeActorCardStatuses(true,'owner',actor.id),false);
    } finally {actorStore.clear('status-test');userStore.clear('status-test');}
    console.log('Actor card status: opt-in, bounded projection and current detailed access passed');
}
