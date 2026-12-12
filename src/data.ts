import {Cost,Good} from './model'
export const goods:Record<Good,string>={O:'Ore',I:'Ice',X:'Crystal',F:'Flux',A:'Alloy',K:'Coolant',B:'Circuit',E:'Energy cell'}
export const buildings:Record<string,{name:string,age:number,cost:Cost,time:number,power:number,r:number,desc:string,storage:number,beds:number}>={
temple:{"name":"Central temple","age":1,"cost":{},"time":0,"power":0,"r":29,"desc":"Unique dock, early fabrication, study, worship, resurrection","storage":80,"beds":6},
depot:{"name":"Depot","age":1,"cost":{"O":12},"time":6,"power":0,"r":14,"desc":"160 storage, two docks, configurable inventory targets","storage":160,"beds":0},
habitat:{"name":"Habitat","age":1,"cost":{"O":16},"time":8,"power":0,"r":13,"desc":"12 additional local housing spaces","storage":0,"beds":12},
solar:{"name":"Solar collector","age":1,"cost":{"O":14},"time":7,"power":0,"r":12,"desc":"Provides power in a radius of 190","storage":0,"beds":0},
foundry:{"name":"Foundry","age":1,"cost":{"O":24},"time":12,"power":4,"r":15,"desc":"Produces alloy","storage":0,"beds":0},
relay:{"name":"Relay","age":1,"cost":{"O":10,"A":2},"time":6,"power":0,"r":9,"desc":"Extends a connected service area and power links","storage":0,"beds":0},
hall:{"name":"Research hall","age":2,"cost":{"O":16,"A":6},"time":14,"power":3,"r":13,"desc":"Generates knowledge with a dedicated researcher","storage":0,"beds":0},
condenser:{"name":"Condenser","age":2,"cost":{"O":12,"A":4},"time":10,"power":3,"r":12,"desc":"Produces coolant","storage":0,"beds":0},
training:{"name":"Training ground","age":2,"cost":{"O":18,"A":8},"time":14,"power":3,"r":16,"desc":"Trains, equips, and demobilizes individual dots","storage":0,"beds":0},
watch:{"name":"Watch post","age":2,"cost":{"O":10,"A":4},"time":8,"power":1,"r":10,"desc":"Early warning and a guard rally point","storage":0,"beds":0},
defense:{"name":"Defense ring","age":2,"cost":{"O":12,"A":8},"time":12,"power":3,"r":14,"desc":"Stationary defensive pulse within its shown radius","storage":0,"beds":0},
workshop:{"name":"Workshop","age":2,"cost":{"O":14,"A":6},"time":12,"power":2,"r":12,"desc":"Fabricates workers away from the god for 8 O each","storage":0,"beds":0},
fabricator:{"name":"Circuit fabricator","age":3,"cost":{"O":20,"A":12,"K":2},"time":18,"power":5,"r":14,"desc":"Produces circuits","storage":0,"beds":0},
dock:{"name":"Trade dock","age":3,"cost":{"O":18,"A":8,"B":4},"time":16,"power":2,"r":19,"desc":"Route policies, 240 storage, and long-distance cargo loading","storage":240,"beds":0},
court:{"name":"Sanctuary court","age":3,"cost":{"A":16,"B":4},"time":18,"power":2,"r":14,"desc":"Adds worship positions beside the original temple only","storage":0,"beds":0},
garden:{"name":"Repair garden","age":3,"cost":{"A":12,"K":4,"B":3},"time":14,"power":3,"r":13,"desc":"Heals returning units with delivered coolant","storage":0,"beds":0},
tower:{"name":"Signal tower","age":3,"cost":{"A":14,"B":5},"time":16,"power":3,"r":10,"desc":"Extended local sensing and safer route forecasts","storage":0,"beds":0},
hub:{"name":"Colony hub","age":4,"cost":{"O":48,"A":24,"K":8,"B":8},"time":30,"power":0,"r":23,"desc":"New service zone, 120 storage, 12 housing, basic fabrication","storage":120,"beds":12},
collector:{"name":"Flux collector","age":4,"cost":{"A":18,"B":6,"K":4},"time":20,"power":5,"r":12,"desc":"Gathers 2 F per 10 operating seconds while a rift is active","storage":0,"beds":0},
plant:{"name":"Cell plant","age":4,"cost":{"A":18,"B":8,"K":6},"time":22,"power":6,"r":14,"desc":"Produces energy cells","storage":0,"beds":0},
accumulator:{"name":"Accumulator","age":4,"cost":{"A":10,"B":3,"E":2},"time":12,"power":0,"r":11,"desc":"Stores up to 600 unused power-seconds for local interruptions","storage":0,"beds":0},
observatory:{"name":"Grand observatory","age":5,"cost":{"A":60,"B":24,"E":12},"time":45,"power":10,"r":22,"desc":"Maps distant opportunities through dispatched survey teams","storage":0,"beds":0},
assembly:{"name":"Assembly hall","age":5,"cost":{"A":48,"B":20,"E":8},"time":40,"power":8,"r":23,"desc":"Coordinates optional multi-stage projects and their deliveries","storage":0,"beds":0}
}
export const ages=['','Awakening','Industry','Coordination','Expansion','Constellation']
